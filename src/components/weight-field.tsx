"use client";
import { useState } from "react";
import { Input, cx, inputClass } from "./ui";

/** Grams in one of each unit. */
const UNITS = { g: 1, kg: 1000, lb: 453.59237 } as const;
type Unit = keyof typeof UNITS;

const toGrams = (amount: string, unit: Unit) => {
  const n = Number(amount);
  return amount.trim() === "" || !Number.isFinite(n) ? "" : String(Math.round(n * UNITS[unit] * 100) / 100);
};

/**
 * Product weight: type it in g, kg or lb. Only grams are saved (the hidden input carries the field's name),
 * and the record shows grams.
 */
export function WeightField({ common, defaultValue }: { common: Record<string, unknown> & { id: string; name: string }; defaultValue: string }) {
  const { name, ...rest } = common;
  const [amount, setAmount] = useState(defaultValue ?? "");
  const [unit, setUnit] = useState<Unit>("g");
  const grams = toGrams(amount, unit);
  return (
    <>
      <input type="hidden" name={name} value={grams} />
      <div className="flex gap-2">
        <Input {...rest} type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="min-w-0 flex-1" />
        <select aria-label="Weight unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={cx(inputClass, "w-20 shrink-0")}>
          <option value="g">g</option>
          <option value="kg">kg</option>
          <option value="lb">lb</option>
        </select>
      </div>
      {unit !== "g" && grams !== "" && <p className="mt-1 text-xs text-ink-2">Saved as {Number(grams).toLocaleString("en-US")} g</p>}
    </>
  );
}
