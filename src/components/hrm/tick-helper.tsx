"use client";
import { useEffect } from "react";

/**
 * Small helper for the bulk location form: ticking a person picks "Only the people I tick",
 * choosing a department picks "Everyone in department", and the header box ticks everyone.
 */
export function TickHelper({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const pick = (v: string) => { const r = form.querySelector<HTMLInputElement>(`input[name="scope"][value="${v}"]`); if (r && !r.disabled) r.checked = true; };
    const boxes = () => [...form.querySelectorAll<HTMLInputElement>('input[name="user_ids"]')];
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.name === "user_ids") pick("selected");
      else if (t.hasAttribute("data-tick-all")) { boxes().forEach((b) => { b.checked = t.checked; }); pick("selected"); }
      else if (t.getAttribute("data-scope") === "department") pick("department");
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, [formId]);
  return null;
}
