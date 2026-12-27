// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useQueryState } from "./useQueryState.js";

afterEach(cleanup);

describe("useQueryState", () => {
  it("asks the same query again on retry, and shows the answer in place of the failure", async () => {
    const load = vi.fn<(signal: AbortSignal) => Promise<number>>().mockRejectedValueOnce(new Error("Timed out")).mockResolvedValueOnce(7);
    const { result } = renderHook(() => useQueryState("same", load));
    await waitFor(() => expect(result.current.error).toBe("Timed out"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.value).toBe(7));
    expect(result.current.error).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
