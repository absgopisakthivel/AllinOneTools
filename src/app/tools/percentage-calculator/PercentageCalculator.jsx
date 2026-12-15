"use client";

import { useState } from "react";

const modes = {
  "percent-of": {
    label: "Percent of a number",
    fields: [
      { name: "first", label: "Percentage", suffix: "%" },
      { name: "second", label: "Number", suffix: "" },
    ],
    formula: (first, second) => (first / 100) * second,
    resultLabel: "Result",
  },
  "what-percent": {
    label: "What percentage",
    fields: [
      { name: "first", label: "Part", suffix: "" },
      { name: "second", label: "Whole", suffix: "" },
    ],
    formula: (first, second) => (first / second) * 100,
    resultLabel: "Percentage",
  },
  "percentage-change": {
    label: "Percentage change",
    fields: [
      { name: "first", label: "Starting value", suffix: "" },
      { name: "second", label: "Final value", suffix: "" },
    ],
    formula: (first, second) => ((second - first) / first) * 100,
    resultLabel: "Change",
  },
};

const formatNumber = (value) =>
  new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 8,
  }).format(value);

export default function PercentageCalculator() {
  const [mode, setMode] = useState("percent-of");
  const [values, setValues] = useState({ first: "", second: "" });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const currentMode = modes[mode];

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setValues({ first: "", second: "" });
    setResult(null);
    setError("");
  };

  const updateValue = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    setResult(null);
    setError("");
  };

  const calculate = (event) => {
    event.preventDefault();
    const first = Number(values.first);
    const second = Number(values.second);

    if (!Number.isFinite(first) || !Number.isFinite(second)) {
      setError("Enter two valid numbers.");
      setResult(null);
      return;
    }

    const denominator = mode === "percentage-change" ? first : second;
    if ((mode === "what-percent" || mode === "percentage-change") && denominator === 0) {
      setError(mode === "what-percent" ? "The whole cannot be zero." : "The starting value cannot be zero.");
      setResult(null);
      return;
    }

    const calculated = currentMode.formula(first, second);
    if (!Number.isFinite(calculated)) {
      setError("This calculation could not be completed.");
      setResult(null);
      return;
    }

    setResult(calculated);
    setError("");
  };

  const reset = () => {
    setValues({ first: "", second: "" });
    setResult(null);
    setError("");
  };

  return (
    <div className="wrap calculator-page">
      <header className="calculator-heading">
        <p className="calculator-kicker">Calculator Tool</p>
        <h1>Percentage Calculator</h1>
        <p className="lead">Calculate percentages, compare values, and find percentage changes in seconds.</p>
      </header>

      <section className="calculator-card" aria-labelledby="calculator-title">
        <h2 id="calculator-title">Choose a calculation</h2>
        <div className="calculator-tabs" aria-label="Calculation type">
          {Object.entries(modes).map(([key, item]) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              onClick={() => changeMode(key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={calculate}>
          <div className="calculator-fields">
            {currentMode.fields.map((field) => (
              <label key={field.name}>
                <span>{field.label}</span>
                <div className="calculator-input">
                  <input
                    type="number"
                    step="any"
                    required
                    value={values[field.name]}
                    onChange={(event) => updateValue(field.name, event.target.value)}
                  />
                  {field.suffix && <span aria-hidden="true">{field.suffix}</span>}
                </div>
              </label>
            ))}
          </div>

          <div className="calculator-actions">
            <button className="btn" type="submit">Calculate</button>
            <button className="calculator-reset" type="button" onClick={reset}>Reset</button>
          </div>
        </form>

        <div className="calculator-result" aria-live="polite">
          {error ? (
            <p className="calculator-error" role="alert">{error}</p>
          ) : result !== null ? (
            <>
              <span>{currentMode.resultLabel}</span>
              <strong>
                {formatNumber(result)}
                {mode !== "percent-of" && "%"}
              </strong>
            </>
          ) : (
            <p>Enter your values to see the result.</p>
          )}
        </div>
      </section>
    </div>
  );
}
