import { useEffect, useState } from "react";
import { FREQUENCIES, calcAge, getBonusPer1000, getRebatePer1000 } from "./policyRules";
import { loadPolicyWorkbook } from "./rateTables";

/* ------------------------------------------------------------------ *
 *  Helpers (formatting + date math only; no business rules here)
 * ------------------------------------------------------------------ */

const nf2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const fmt = (n) => nf2.format(n);
const fmt0 = (n) => nf0.format(n);
const policyDisplayName = (name) => name === "Term Assurance" ? "Fixed Terms" : name;

const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const fmtMonthYear = (d) => new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(d);
const round2 = (n) => Math.round(n * 100) / 100;

function parseISO(s) {
    if (!s) return null;
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return isNaN(dt) ? null : dt;
}

function compute({ duration, amount, terms, freq, rebatePer1000, bonusPer1000, declarationDate }) {
    const units = amount / 1000;
    const monthly = round2(units * terms.premiumPer1000);
    const totalMonthly = monthly * 12 * duration;

    const installments = freq.perYear * duration;
    const gross = monthly * freq.months;
    const rebatePerInst = units * rebatePer1000;
    const payable = gross - rebatePerInst;
    const totalRebate = rebatePerInst * installments;
    const totalDeposit = totalMonthly - totalRebate;
    const maturityPayout = bonusPer1000 == null
        ? null
        : round2(amount + units * bonusPer1000);

    const maturity = new Date(
        declarationDate.getFullYear() + duration,
        declarationDate.getMonth(),
        declarationDate.getDate() - 1,
    );
    const lastInstallment = new Date(
        declarationDate.getFullYear(),
        declarationDate.getMonth() + duration * 12 - 1,
        1,
    );
    return {
        monthly,
        totalMonthly,
        installments,
        gross,
        payable,
        totalRebate,
        totalDeposit,
        maturityPayout,
        bonusPer1000,
        maturity,
        lastInstallment,
    };
}

/* ------------------------------------------------------------------ *
 *  Small UI pieces
 * ------------------------------------------------------------------ */

function Label({ children, aside }) {
    return (
        <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-stone-600">{children}</span>
            {aside}
        </div>
    );
}

function Notice({ title, body }) {
    return (
        <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <div className="mb-5 h-px w-10 bg-[#718A75]" />
            <p className="text-xl font-medium text-stone-800">
                {title}
            </p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-stone-500">{body}</p>
        </div>
    );
}

/* ------------------------------------------------------------------ *
 *  Main
 * ------------------------------------------------------------------ */

export default function PliCalculatorPremium() {
    const [rateTables, setRateTables] = useState(null);
    const [rateLoadError, setRateLoadError] = useState(null);
    const [policyName, setPolicyName] = useState("");
    const [dob, setDob] = useState("2002-04-08");
    const [declarationDate, setDeclarationDate] = useState(() => {
        const n = new Date();
        return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
    });
    const [termSel, setTermSel] = useState("");
    const [amount, setAmount] = useState(500000);
    const [freqKey, setFreqKey] = useState("quarterly");

    useEffect(() => {
        let active = true;
        loadPolicyWorkbook()
            .then((tables) => {
                if (!active) return;
                setRateTables(tables);
                setPolicyName(tables.policies[0]?.name ?? "");
            })
            .catch((error) => {
                if (!active) return;
                console.error("Failed to load PLI policy rates.", error);
                setRateLoadError(error);
            });
        return () => {
            active = false;
        };
    }, []);

    // --- derive everything from the inputs + rules ---
    const dobDate = parseISO(dob);
    const declaration = parseISO(declarationDate);
    const dobValid = !!dobDate && !!declaration && dobDate < declaration;
    const age = dobValid ? calcAge(dobDate, declaration) : null;

    const selectedPolicy = rateTables?.policies.find((policy) => policy.name === policyName) ?? null;
    const options = Object.entries(selectedPolicy?.rates[age] ?? {})
        .map(([key, option]) => ({
            ...option,
            key,
        }))
        .sort((a, b) => a.duration - b.duration);
    const selectedOption = options.find((option) => option.key === termSel) ?? options[0] ?? null;
    const duration = selectedOption?.duration ?? null;
    const terms = selectedOption;
    const usesMaturityAge = options.some((option) => option.maturityAge != null);
    const maturityAge = selectedOption?.maturityAge ?? (age != null && duration != null ? age + duration : null);

    const amt = Number(amount);
    const amtOk = Number.isFinite(amt) && amt > 0;

    const freq = FREQUENCIES.find((f) => f.key === freqKey);
    const rebatePer1000 = getRebatePer1000(freq.key, age, duration);
    const bonusPer1000 = getBonusPer1000(policyName);
    const result = terms && amtOk
        ? compute({ duration, amount: amt, terms, freq, rebatePer1000, bonusPer1000, declarationDate: declaration })
        : null;

    let issue = null;
    if (rateLoadError)
        issue = {
            title: "Could not load policy rates",
            body: "The calculator could not read PLI_rate_tables_transcribed.xlsx. Check that the workbook is available and try again.",
        };
    else if (!rateTables)
        issue = { title: "Loading policy rates", body: "Reading the policy rates from the Excel workbook." };
    else if (!selectedPolicy)
        issue = { title: "No policy rate tables found", body: "The Excel workbook does not contain a readable policy table." };
    else if (!declaration) issue = { title: "Check the declaration date", body: "Enter a valid date for the policy illustration." };
    else if (!dobValid) issue = { title: "Check the date of birth", body: "Enter a date of birth before the declaration date." };
    else if (!Object.hasOwn(selectedPolicy.rates, age))
        issue = {
            title: `No rates for age ${age}`,
            body: `The workbook has no ${policyDisplayName(policyName)} rates for this entry age.`,
        };
    else if (!terms)
        issue = {
            title: `No terms for age ${age}`,
            body: `The workbook has no available ${policyDisplayName(policyName)} terms for this entry age.`,
        };
    else if (!amtOk)
        issue = {
            title: "Check the policy amount",
            body: "Enter a policy amount greater than zero.",
        };

    const presets = [100000, 300000, 500000, 1000000];

    return (
        <div className="min-h-dvh overflow-x-hidden bg-[#F4F3EF] px-3 py-3 text-stone-800 antialiased sm:px-5 sm:py-4 lg:h-dvh lg:overflow-hidden">
            <div className="mx-auto flex min-h-[calc(100dvh-1.5rem)] max-w-6xl flex-col sm:min-h-[calc(100dvh-2rem)] lg:h-full lg:min-h-0">
                {/* Masthead */}
                <header className="mb-3 flex shrink-0 items-center justify-between border-b border-stone-300 pb-2">
                    <div className="flex items-center gap-3">
                        <img
                            src={`${import.meta.env.BASE_URL}images/Postal_Life_Insurance-2024.jpg`}
                            alt="Postal Life Insurance logo"
                            className="h-10 w-16 shrink-0 rounded-md border border-[#718A75]/40 bg-white object-contain p-0.5"
                        />
                        <div>
                            <p className="text-xs font-semibold text-stone-700">Postal Life Insurance</p>
                            <h1 className="mt-0.5 text-lg font-medium text-stone-800 sm:text-xl">
                                ডাক জীবন বীমা
                            </h1>
                        </div>
                    </div>
                    <p className="hidden text-sm text-stone-500 sm:block">
                        For {declaration ? fmtDate(declaration) : "—"}
                    </p>
                </header>

                <div className="grid min-h-0 flex-1 grid-rows-[auto_auto] overflow-visible rounded-xl border border-stone-200 bg-white shadow-sm lg:flex-none lg:grid-cols-[320px_minmax(0,1fr)] lg:grid-rows-[auto] lg:overflow-hidden">
                    {/* ================= INPUT PANEL ================= */}
                    <aside className="bg-[#F8F7F3] p-3 sm:p-4 lg:p-5">
                        <div className="calculator-inputs grid grid-cols-2 gap-x-3 gap-y-2.5 xl:block xl:space-y-4">
                            {/* Policy type */}
                            <div className="col-span-2 xl:col-span-1">
                                <Label>Policy type</Label>
                                <select
                                    value={policyName}
                                    onChange={(e) => {
                                        setPolicyName(e.target.value);
                                        setTermSel("");
                                    }}
                                    disabled={!rateTables}
                                    className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800 outline-none transition focus:border-[#718A75] focus:ring-2 focus:ring-[#718A75]/20"
                                >
                                    {rateTables?.policies.map((policy) => (
                                        <option key={policy.name} value={policy.name}>{policyDisplayName(policy.name)}</option>
                                    ))}
                                </select>
                            </div>

                            {/* DOB */}
                            <div>
                                <Label
                                    aside={
                                        age != null && (
                                            <span className="rounded-md bg-[#E8EEE8] px-2 py-1 text-xs text-[#49644F]">
                                                Age {age}
                                            </span>
                                        )
                                    }
                                >
                                    Date of birth
                                </Label>
                                <input
                                    type="date"
                                    value={dob}
                                    max={declarationDate || undefined}
                                    onChange={(e) => setDob(e.target.value)}
                                    className="date-input w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800 outline-none transition focus:border-[#718A75] focus:ring-2 focus:ring-[#718A75]/20 sm:px-3"
                                />
                            </div>

                            {/* Declaration date */}
                            <div>
                                <Label>Declaration date</Label>
                                <input
                                    type="date"
                                    value={declarationDate}
                                    onChange={(e) => setDeclarationDate(e.target.value)}
                                    className="date-input w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800 outline-none transition focus:border-[#718A75] focus:ring-2 focus:ring-[#718A75]/20 sm:px-3"
                                />
                            </div>

                            {/* Duration */}
                            <div className="col-span-2 xl:col-span-1">
                                <Label>{usesMaturityAge ? "Maturity age" : "Policy term"}</Label>
                                {options.length ? (
                                    <>
                                        <select
                                            value={selectedOption?.key ?? ""}
                                            onChange={(e) => setTermSel(e.target.value)}
                                            className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800 outline-none transition focus:border-[#718A75] focus:ring-2 focus:ring-[#718A75]/20"
                                        >
                                            {options.map((option) => (
                                                <option
                                                    key={option.key}
                                                    value={option.key}
                                                >
                                                    {option.maturityAge != null
                                                        ? `Maturity age ${option.maturityAge} (${option.duration}-year term)`
                                                        : `${option.duration} years`}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="mt-1 text-[10px] leading-snug text-stone-500">
                                            {usesMaturityAge
                                                ? "Choose a listed maturity age; the policy term is shown in parentheses."
                                                : `Choose a term with a rate listed for age ${age}.`}
                                        </p>
                                        {options.length === 1 && (
                                            <p className="term-data-note mt-1 text-[10px] text-stone-500">Only term with rates in the workbook for this age</p>
                                        )}
                                    </>
                                ) : (
                                    <p className="rounded-md border border-dashed border-stone-300 px-3 py-2 text-xs text-stone-500">
                                        {age != null ? "No term available for this age" : "Enter a valid age first"}
                                    </p>
                                )}
                            </div>

                            {/* Amount */}
                            <div className="col-span-2 xl:col-span-1">
                                <Label>Policy amount</Label>
                                <div className="relative">
                                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-500">৳</span>
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        step={1}
                                        value={amount}
                                        onChange={(e) => setAmount(e.target.value)}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        className="w-full rounded-md border border-stone-300 bg-white py-2 pl-8 pr-3 text-sm tabular-nums text-stone-800 outline-none transition focus:border-[#718A75] focus:ring-2 focus:ring-[#718A75]/20"
                                    />
                                </div>
                                <div className="amount-presets mt-2 flex flex-wrap gap-1.5">
                                    {presets.map((p) => (
                                        <button
                                            key={p}
                                            type="button"
                                            onClick={() => setAmount(p)}
                                            className={
                                                "shrink-0 rounded border px-2 py-1 text-[10px] transition " +
                                                (amt === p ? "border-[#718A75] bg-[#E8EEE8] text-[#3F5945]" : "border-stone-300 bg-white text-stone-600 hover:border-stone-400")
                                            }
                                        >
                                            {fmt0(p)}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Frequency */}
                            <div className="col-span-2 xl:col-span-1">
                                <Label>Payment frequency</Label>
                                <div className="grid grid-cols-4 gap-1">
                                    {FREQUENCIES.map((f) => (
                                        <button
                                            key={f.key}
                                            type="button"
                                            onClick={() => setFreqKey(f.key)}
                                            className={
                                                "whitespace-nowrap rounded border py-1.5 text-[10px] font-medium transition-colors sm:text-xs " +
                                                (f.key === freqKey ? "border-[#718A75] bg-[#E8EEE8] text-[#3F5945]" : "border-stone-300 bg-white text-stone-600 hover:border-stone-400")
                                            }
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </aside>

                    {/* ================= RESULT PANEL ================= */}
                    <section className="p-3 sm:p-4 lg:min-h-0 lg:overflow-hidden lg:flex lg:h-auto lg:flex-col lg:p-5">
                        {!result ? (
                            <Notice {...issue} />
                        ) : (
                            <div className="flex flex-col gap-3 lg:h-auto lg:min-h-0 lg:gap-4">
                                {/* Hero */}
                                <div className="shrink-0">
                                    <p className="text-xs font-medium text-stone-500 sm:text-sm">
                                        Maturity payout{maturityAge != null ? ` · age ${maturityAge}` : ""}
                                    </p>
                                    <p className="mt-1 whitespace-nowrap text-[clamp(1.7rem,4vw,2.7rem)] font-semibold leading-tight tabular-nums text-stone-800">
                                        {result.maturityPayout == null
                                            ? "Not verified"
                                            : (
                                                <>
                                                    <span className="mr-1 text-[0.8em] text-[#55705C]">৳</span>
                                                    {fmt(result.maturityPayout)}
                                                </>
                                            )}
                                    </p>
                                    <p className="mt-1 text-[10px] text-stone-500 sm:text-xs">
                                        {result.bonusPer1000 == null
                                            ? "Maturity bonus for this term is not verified."
                                            : `Includes a bonus of ৳${fmt0(result.bonusPer1000)} per ৳1,000 sum assured (33%).`}
                                    </p>
                                    <p className="mt-1 text-[10px] leading-snug text-stone-500 sm:text-sm">
                                        {policyDisplayName(selectedPolicy.name)} · Term ends <span className="font-medium text-stone-700">{fmtDate(result.maturity)}</span>
                                        <span className="last-installment"> · Last installment {fmtMonthYear(result.lastInstallment)}</span>
                                    </p>
                                </div>

                                {/* Key figures */}
                                <div className="key-figures grid shrink-0 grid-cols-2 gap-1.5 sm:gap-2 md:grid-cols-3 xl:grid-cols-5">
                                    <div className="rounded-lg border border-stone-200 bg-[#FAFAF8] p-2 sm:p-3">
                                        <p className="text-[10px] leading-tight text-stone-500 sm:text-xs">Monthly premium</p>
                                        <p className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-stone-800 sm:text-base">
                                            ৳{fmt(result.monthly)}
                                        </p>
                                    </div>
                                    <div className="rounded-lg border border-stone-200 bg-[#FAFAF8] p-2 sm:p-3">
                                        <p className="text-[10px] leading-tight text-stone-500 sm:text-xs">Premium payable · {freq.label}</p>
                                        <p className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-stone-800 sm:text-base">
                                            ৳{fmt(result.payable)}
                                        </p>
                                        {result.totalRebate > 0 && (
                                            <p className="mt-0.5 hidden text-[10px] text-[#55705C] lg:block">was ৳ {fmt(result.gross)}</p>
                                        )}
                                    </div>
                                    <div className="rounded-lg border border-stone-200 bg-[#FAFAF8] p-2 sm:p-3">
                                        <p className="text-[10px] leading-tight text-stone-500 sm:text-xs">Total premiums before rebate</p>
                                        <p className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-stone-800 sm:text-base">
                                            ৳{fmt(result.totalMonthly)}
                                        </p>
                                    </div>
                                    <div className="rounded-lg border border-stone-200 bg-[#FAFAF8] p-2 sm:p-3">
                                        <p className="text-[10px] leading-tight text-stone-500 sm:text-xs">Total deposit</p>
                                        <p className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-stone-800 sm:text-base">
                                            ৳{fmt(result.totalDeposit)}
                                        </p>
                                        {result.totalRebate > 0 && (
                                            <p className="mt-0.5 text-[10px] text-stone-500">after rebate</p>
                                        )}
                                    </div>
                                    <div className="rebate-summary rounded-lg border border-stone-200 bg-[#FAFAF8] p-2 sm:p-3">
                                        <p className="text-[10px] leading-tight text-stone-500 sm:text-xs">Total rebate</p>
                                        <p className="mt-1 whitespace-nowrap text-xs font-semibold tabular-nums text-[#55705C] sm:text-base">
                                            {result.totalRebate > 0 ? `৳${fmt(result.totalRebate)}` : "—"}
                                        </p>
                                    </div>
                                </div>

                                {/* Compare */}
                                <div className="comparison-section hidden lg:block">
                                    <p className="mb-1.5 text-xs font-medium text-stone-600">
                                        Compare payment modes
                                    </p>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs">
                                            <thead className="border-b border-stone-200 text-stone-500">
                                                <tr className="text-left">
                                                    <th className="py-1.5 font-normal">Mode</th>
                                                    <th className="py-1.5 text-right font-normal">Per installment</th>
                                                    <th className="py-1.5 text-right font-normal">Rebate</th>
                                                    <th className="py-1.5 text-right font-normal">Total deposit</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {FREQUENCIES.map((f) => {
                                                    const r = compute({
                                                        duration,
                                                        amount: amt,
                                                        terms,
                                                        freq: f,
                                                        rebatePer1000: getRebatePer1000(f.key, age, duration),
                                                        bonusPer1000,
                                                        declarationDate: declaration,
                                                    });
                                                    const active = f.key === freqKey;
                                                    return (
                                                        <tr
                                                            key={f.key}
                                                            onClick={() => setFreqKey(f.key)}
                                                            className={
                                                                "cursor-pointer border-b border-stone-100 transition hover:bg-stone-50 " +
                                                                (active ? "bg-[#E8EEE8]" : "")
                                                            }
                                                        >
                                                            <td className="py-2 pl-2 font-medium text-stone-800">{f.label}</td>
                                                            <td className="py-2 text-right tabular-nums">{fmt(r.payable)}</td>
                                                            <td className="py-2 text-right tabular-nums text-[#55705C]">
                                                                {r.totalRebate > 0 ? fmt(r.totalRebate) : "—"}
                                                            </td>
                                                            <td className="py-2 pr-2 text-right font-medium tabular-nums text-stone-800">
                                                                {fmt(r.totalDeposit)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>
                </div>

                <footer className="brand-footer mt-2 shrink-0 items-center justify-between border-t border-stone-300 pt-2 text-[10px] text-stone-500">
                    <p></p>
                    <p>Developed by <span className="font-medium text-stone-700">Shafee Ahmed</span></p>
                </footer>
            </div>
        </div>
    );
}