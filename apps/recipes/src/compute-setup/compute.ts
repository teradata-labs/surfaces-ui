import { type DataSource, OperationError, type OperationSpec, StaleOperationError, memoryDataSource, memoryOperations } from "@surfaces-ui/data";

/** One size of compute: what it has and what it costs. Made-up figures. */
export const SIZES = [
  { size: "XS", vcpus: 2, memory_gb: 16, credits_per_hour: 1 },
  { size: "S", vcpus: 4, memory_gb: 32, credits_per_hour: 2 },
  { size: "M", vcpus: 8, memory_gb: 64, credits_per_hour: 4 },
  { size: "L", vcpus: 16, memory_gb: 128, credits_per_hour: 8 },
  { size: "XL", vcpus: 32, memory_gb: 256, credits_per_hour: 16 },
] as const;
export const REGIONS = ["us-east", "us-west", "eu-central", "ap-southeast"] as const;
/** The account's limit: credits an hour across every running compute, counted at its most clusters. */
export const CREDIT_LIMIT = 48;

/** One compute: a named pool of clusters that runs queries. `version` goes up with every change to its settings. */
export type Compute = {
  name: string;
  workload: string;
  region: string;
  size: string;
  credits_per_hour: number;
  min_clusters: number;
  max_clusters: number;
  auto_suspend_minutes: number;
  auto_resume: boolean;
  status: "running" | "suspended";
  most_credits_per_hour: number;
  created_by: string;
  version: number;
};

const credits = (size: string) => SIZES.find((s) => s.size === size)!.credits_per_hour;
const compute = (c: Omit<Compute, "credits_per_hour" | "most_credits_per_hour">): Compute => ({ ...c, credits_per_hour: credits(c.size), most_credits_per_hour: credits(c.size) * c.max_clusters });

export const sampleComputes = (): Compute[] => [
  compute({ name: "reporting", workload: "Analytics", region: "us-east", size: "M", min_clusters: 1, max_clusters: 3, auto_suspend_minutes: 10, auto_resume: true, status: "running", created_by: "Ana Ruiz", version: 4 }),
  compute({ name: "etl-nightly", workload: "Loading", region: "us-east", size: "L", min_clusters: 1, max_clusters: 1, auto_suspend_minutes: 5, auto_resume: true, status: "suspended", created_by: "Ben Okafor", version: 2 }),
  compute({ name: "app-serving", workload: "Transactional", region: "eu-central", size: "S", min_clusters: 2, max_clusters: 4, auto_suspend_minutes: 0, auto_resume: false, status: "running", created_by: "Ana Ruiz", version: 7 }),
];

/**
 * The database's compute, in memory: a `DataSource` that reads the computes and the sizes as they are now, and the
 * operations that create, change, suspend, resume and delete one. The rules are the platform's and stay on its side:
 * a name is unique, the account has a credit limit, and a running compute is suspended before it is deleted.
 */
export function computeBackend(options: { actor?: { id: string; name: string } } = {}) {
  const actor = options.actor ?? { id: "u-ana", name: "Ana Ruiz" };
  let computes = sampleComputes();
  let source = memoryDataSource({ tables: { computes, sizes: [...SIZES] } });
  const changed = (rows: Compute[]) => {
    computes = rows;
    source = memoryDataSource({ tables: { computes: rows, sizes: [...SIZES] } });
  };
  const dataSource = new Proxy({} as DataSource, { get: (_target, key) => (...args: unknown[]) => (source as unknown as Record<PropertyKey, (...a: unknown[]) => unknown>)[key]!(...args) });
  const find = (name: unknown) => {
    const found = computes.find((c) => c.name === name);
    if (!found) throw new OperationError(`There is no compute called ${String(name)}.`);
    return found;
  };
  // What every running compute may use at most, leaving one out (the one being changed).
  const inUse = (except?: string) => computes.filter((c) => c.status === "running" && c.name !== except).reduce((sum, c) => sum + c.most_credits_per_hour, 0);
  const withinLimit = (name: string, size: string, max: number) => {
    const wanted = credits(size) * max;
    const others = inUse(name);
    if (others + wanted > CREDIT_LIMIT)
      throw new OperationError(`That needs up to ${wanted} credits an hour, and running compute already uses up to ${others} of the account's ${CREDIT_LIMIT}. Choose a smaller size or fewer clusters, or suspend another compute first.`);
  };
  const sizeArg = { name: "size", label: "Size", type: "choice", options: SIZES.map((s) => s.size), required: true, help: "Each step up doubles the CPUs, the memory and the credits an hour." } as const;
  const suspendArg = { name: "auto_suspend_minutes", label: "Suspend after idle (minutes)", type: "integer", required: true, min: 0, max: 1440, help: "0 never suspends: it costs credits all day." } as const;
  const maxArg = { name: "max_clusters", label: "Most clusters", type: "integer", required: true, min: 1, max: 10, help: "Clusters are added when queries queue, up to this many." } as const;
  const specs: OperationSpec[] = [
    {
      id: "create-compute",
      title: "Create compute",
      description: "Creates a compute and starts it. It uses credits from the moment it starts.",
      effect: "create",
      target: "platform.computes",
      risk: "high",
      args: [
        { name: "name", label: "Name", type: "text", required: true, pattern: "[a-z][a-z0-9-]{2,30}", help: "Lower-case letters, digits and dashes." },
        { name: "workload", label: "Workload", type: "choice", options: ["Analytics", "Transactional", "Loading"], required: true },
        { name: "region", label: "Region", type: "choice", options: [...REGIONS], required: true },
        sizeArg,
        { name: "min_clusters", label: "Fewest clusters", type: "integer", required: true, min: 1, max: 10 },
        maxArg,
        suspendArg,
        { name: "auto_resume", label: "Start again when a query arrives", type: "boolean" },
      ],
      refreshes: ["memory"],
      run: (args) => {
        const name = String(args.name);
        if (computes.some((c) => c.name === name)) throw new OperationError(`There is already a compute called ${name}. Choose another name.`);
        if (Number(args.min_clusters) > Number(args.max_clusters)) throw new OperationError("Fewest clusters is more than most clusters. Make most at least as many.");
        withinLimit(name, String(args.size), Number(args.max_clusters));
        changed([
          ...computes,
          compute({ name, workload: String(args.workload), region: String(args.region), size: String(args.size), min_clusters: Number(args.min_clusters), max_clusters: Number(args.max_clusters), auto_suspend_minutes: Number(args.auto_suspend_minutes), auto_resume: args.auto_resume === true, status: "running", created_by: actor.name, version: 1 }),
        ]);
        return { affected: 1, result: { name }, message: `Created ${name}. It is running.` };
      },
    },
    {
      id: "update-compute",
      title: "Save compute settings",
      description: "Changes one compute's size, most clusters and idle time. Refuses a save made over someone else's change.",
      effect: "update",
      target: "platform.computes",
      args: [{ name: "name", label: "Compute", type: "text", required: true }, sizeArg, maxArg, suspendArg, { name: "version", label: "Version", type: "integer", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const c = find(args.name);
        if (c.version !== args.version) throw new StaleOperationError("Someone else changed this compute since you read it. Read it again to see their change; what you typed is kept.");
        if (Number(args.max_clusters) < c.min_clusters) throw new OperationError(`Most clusters cannot be fewer than its fewest (${c.min_clusters}).`);
        if (c.status === "running") withinLimit(c.name, String(args.size), Number(args.max_clusters));
        changed(computes.map((x) => (x === c ? compute({ ...c, size: String(args.size), max_clusters: Number(args.max_clusters), auto_suspend_minutes: Number(args.auto_suspend_minutes), version: c.version + 1 }) : x)));
        return { affected: 1, message: `Saved ${c.name}.` };
      },
    },
    {
      id: "suspend-compute",
      title: "Suspend compute",
      description: "Stops a compute. Queries running on it are let finish; it uses no credits while suspended.",
      effect: "update",
      target: "platform.computes",
      args: [{ name: "name", label: "Compute", type: "text", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const c = find(args.name);
        if (c.status === "suspended") throw new OperationError(`${c.name} is already suspended.`);
        changed(computes.map((x) => (x === c ? { ...c, status: "suspended" } : x)));
        return { affected: 1, message: `Suspended ${c.name}.` };
      },
    },
    {
      id: "resume-compute",
      title: "Resume compute",
      description: "Starts a suspended compute. It uses credits from the moment it starts.",
      effect: "update",
      target: "platform.computes",
      args: [{ name: "name", label: "Compute", type: "text", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const c = find(args.name);
        if (c.status === "running") throw new OperationError(`${c.name} is already running.`);
        withinLimit(c.name, c.size, c.max_clusters);
        changed(computes.map((x) => (x === c ? { ...c, status: "running" } : x)));
        return { affected: 1, message: `Resumed ${c.name}.` };
      },
    },
    {
      id: "delete-compute",
      title: "Delete compute",
      description: "Deletes a suspended compute and its settings, for good. Data is not touched.",
      effect: "delete",
      target: "platform.computes",
      risk: "irreversible",
      reasonRequired: true,
      args: [{ name: "name", label: "Compute", type: "text", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const c = find(args.name);
        if (c.status === "running") throw new OperationError(`${c.name} is running. Suspend it first, so no query running on it is cut off.`);
        changed(computes.filter((x) => x !== c));
        return { affected: 1, message: `Deleted ${c.name}.` };
      },
    },
  ];
  const operations = memoryOperations({ operations: specs, actor: () => actor, dataSource });
  /** A change made by someone else, as another session would make it. */
  const touch = (name: string, change: Partial<Compute>) => changed(computes.map((c) => (c.name === name ? compute({ ...c, ...change, version: c.version + 1 }) : c)));
  return { dataSource, operations, computes: () => computes, touch };
}
