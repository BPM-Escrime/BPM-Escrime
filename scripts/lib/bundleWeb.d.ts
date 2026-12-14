// Types du module de mesure du bundle web (scripts/lib/bundleWeb.js, #2578 lot 5)
export interface WebBudgets {
  webEntry: number;
  webTotal: number;
}
export type WebMeasure =
  | { missing: string }
  | { missing: null; entry: number; total: number };
export declare const WEB_BUDGETS: WebBudgets;
export declare function measureWeb(dir: string): WebMeasure;
export declare function overBudget(measure: WebMeasure, budgets?: WebBudgets): string[];
