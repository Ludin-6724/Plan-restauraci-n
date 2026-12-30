import { describe, expect, it, vi, afterEach } from "vitest";
import { updateFinanceUrlShallow } from "../utils/shallow-finance-url";

describe("updateFinanceUrlShallow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates query parameters via window.history.pushState without full reload", () => {
    const pushSpy = vi.fn();
    const replaceSpy = vi.fn();
    const mockWindow = {
      location: {
        href: "https://colibri.example.com/finanzas",
        pathname: "/finanzas",
        search: "",
      },
      history: {
        pushState: pushSpy,
        replaceState: replaceSpy,
      },
    };
    vi.stubGlobal("window", mockWindow);

    const next = updateFinanceUrlShallow((params) => {
      params.set("tab", "calendario");
    }, "push");

    expect(next).toBe("/finanzas?tab=calendario");
    expect(pushSpy).toHaveBeenCalledWith(null, "", "/finanzas?tab=calendario");
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  it("uses replaceState and skips redundant calls when URL is unchanged", () => {
    const pushSpy = vi.fn();
    const replaceSpy = vi.fn();
    vi.stubGlobal("window", {
      location: {
        href: "https://colibri.example.com/finanzas?tab=movimientos&q=cafe",
        pathname: "/finanzas",
        search: "?tab=movimientos&q=cafe",
      },
      history: {
        pushState: pushSpy,
        replaceState: replaceSpy,
      },
    });

    const unchanged = updateFinanceUrlShallow((params) => {
      params.set("q", "cafe");
    }, "replace");
    expect(unchanged).toBe("/finanzas?tab=movimientos&q=cafe");
    expect(replaceSpy).not.toHaveBeenCalled();

    const cleared = updateFinanceUrlShallow((params) => {
      params.delete("q");
    }, "replace");
    expect(cleared).toBe("/finanzas?tab=movimientos");
    expect(replaceSpy).toHaveBeenCalledWith(null, "", "/finanzas?tab=movimientos");
  });
});
