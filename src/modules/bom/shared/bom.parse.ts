import { BomError } from "./bom.error";

export const text = (value: unknown, label: string, max: number, required = true) => {
  const result = typeof value === "string" ? value.trim() : "";
  if ((required && !result) || result.length > max) throw new BomError(`${label} is required and must be at most ${max} characters.`);
  return result;
};

export const amount = (value: unknown, label: string, max: number) => {
  const result = Number(value);
  if (value === "" || value === null || !Number.isFinite(result) || result < 0 || result > max) {
    throw new BomError(`${label} must be a number from 0 to ${max}.`);
  }
  return Math.round(result * 100) / 100;
};
