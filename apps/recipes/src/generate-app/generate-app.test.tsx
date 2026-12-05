// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { AppView, analyticsRenderers } from "@surfaces-ui/spec/react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { appAgent } from "./agent.js";
import { customers, replies, scripted, toolAnswers } from "./script.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { customers } });

describe("generate a whole app with Claude", () => {
  it("returns every problem to Claude, a wrong column among them, keeps only the fixed app, and the app it keeps runs", async () => {
    const { client, sent } = scripted(replies());
    const kept: AppDocument[] = [];
    const agent = appAgent(dataSource, (app) => void kept.push(app), client);
    for await (const _ of agent.send({ input: { case: "text", value: "Build me a small CRM over customers" } })) void _;

    // The system prompt is the app prompt; Claude was sent its first app's problems as the tool's error.
    expect(JSON.stringify(sent[0]!.system)).toContain("write_app");
    const [one, two, three] = toolAnswers(sent);
    expect(one!.refused).toBe(true);
    expect(one!.text).toContain("/customer/[id]");
    expect(one!.text).toContain("is not a route of this app");
    expect(one!.text).toContain("/app/filters is not declared in the app's state.");

    // Its second app is a sound document, so the data is asked: the column is not there, and Claude is told which are.
    expect(two!.refused).toBe(true);
    expect(two!.text).toContain('- /pages/1/page/value/column: "lifetime_val" is not a column of this component\'s query. Columns: customer_id, name, segment, lifetime_value.');
    expect(three!.refused).toBe(false);
    expect(kept).toHaveLength(1);

    // The kept app runs: the list opens a customer, whose page shows that customer's value.
    function Host() {
      const [location, setLocation] = useState("/");
      return (
        <ThemeProvider storage={null}>
          <DataSourceProvider dataSource={dataSource}>
            <AppView app={kept[0]!} catalog={analyticsCatalog} renderers={analyticsRenderers} location={location} onNavigate={setLocation} storage={null} />
          </DataSourceProvider>
        </ThemeProvider>
      );
    }
    render(<Host />);
    fireEvent.click(await screen.findByText("Grace"));
    await waitFor(() => expect(screen.getByText("5,400")).toBeTruthy());
    fireEvent.click(screen.getByRole("link", { name: "All customers" }));
    expect(await screen.findByText("Ada")).toBeTruthy();
  });
});
