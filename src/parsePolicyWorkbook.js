import * as XLSX from "@e965/xlsx";

const parsePolicySheet = (workbook, sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
    const title = String(rows[0]?.[0] ?? "").trim();
    const headerIndex = rows.findIndex((row) => row[0] === "Entry age");
    if (!title || headerIndex < 0) return null;

    const options = rows[headerIndex].slice(1).map((header) => {
        const value = String(header ?? "").trim();
        const maturityMatch = value.match(/^Maturity age (\d+)$/);
        if (maturityMatch) {
            return { key: Number(maturityMatch[1]), maturityAge: Number(maturityMatch[1]) };
        }

        const termMatch = value.match(/^Term (\d+) years?$/);
        if (termMatch) return { key: Number(termMatch[1]), term: Number(termMatch[1]) };
        if (header == null || value === "") return null;
        throw new Error(`Unrecognized rate column "${value}" in ${sheetName}.`);
    });

    const rates = {};
    for (const row of rows.slice(headerIndex + 1)) {
        if (row[0] == null || row[0] === "") continue;
        const age = Number(row[0]);
        if (!Number.isInteger(age)) {
            throw new Error(`Invalid entry age in ${sheetName}: ${row[0]}.`);
        }

        const ageRates = {};
        options.forEach((option, columnIndex) => {
            if (!option) return;
            const rate = row[columnIndex + 1];
            if (rate == null || rate === "") return;
            if (!Number.isFinite(Number(rate)) || Number(rate) <= 0) {
                throw new Error(`Invalid premium rate for age ${age} in ${sheetName}.`);
            }
            ageRates[option.key] = {
                premiumPer1000: Number(rate),
                duration: option.maturityAge != null ? option.maturityAge - age : option.term,
                maturityAge: option.maturityAge ?? null,
            };
        });
        if (Object.keys(ageRates).length) rates[age] = ageRates;
    }

    return { name: title, rates };
};

const parseRebateSheet = (workbook, sheetName, policyNames) => {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        defval: null,
        raw: true,
    });
    const headerIndex = rows.findIndex((row) => row[0] === "Frequency" && row[1] === "Rebate");
    if (headerIndex < 0) return null;

    const rebateDescription = String(rows[1]?.[0] ?? "").toLowerCase();
    const policyName = policyNames.find((name) => rebateDescription.includes(name.toLowerCase()));
    if (!policyName) {
        throw new Error(`Could not identify which policy uses the rebates in ${sheetName}.`);
    }

    const rebates = {};
    for (const row of rows.slice(headerIndex + 1)) {
        if (row[0] == null || row[1] == null) continue;
        const frequency = String(row[0]).toLowerCase();
        const key = frequency.startsWith("yearly")
            ? "yearly"
            : frequency.startsWith("half-yearly")
                ? "half"
                : frequency.startsWith("quarterly")
                    ? "quarterly"
                    : frequency.startsWith("monthly")
                        ? "monthly"
                        : null;
        if (!key || !Number.isFinite(Number(row[1]))) {
            throw new Error(`Invalid advance rebate row in ${sheetName}.`);
        }
        rebates[key] = Number(row[1]);
    }

    return { policyName, rebates };
};

export function parsePolicyWorkbook(data) {
    const workbook = XLSX.read(data, { type: "array" });
    const policies = workbook.SheetNames
        .map((sheetName) => parsePolicySheet(workbook, sheetName))
        .filter(Boolean);

    if (!policies.length) throw new Error("No policy rate tables were found in the workbook.");

    const rebateSheets = workbook.SheetNames
        .map((sheetName) => parseRebateSheet(workbook, sheetName, policies.map(({ name }) => name)))
        .filter(Boolean);

    return {
        policies,
        rebatesByPolicy: Object.fromEntries(rebateSheets.map(({ policyName, rebates }) => [policyName, rebates])),
    };
}
