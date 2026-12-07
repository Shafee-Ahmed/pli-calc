import workbookUrl from "../PLI_rate_tables_transcribed.xlsx?url";

export async function loadPolicyWorkbook() {
    const response = await fetch(workbookUrl);
    if (!response.ok) {
        throw new Error(`Could not load the policy rate workbook (HTTP ${response.status}).`);
    }
    const { parsePolicyWorkbook } = await import("./parsePolicyWorkbook.js");
    return parsePolicyWorkbook(await response.arrayBuffer());
}
