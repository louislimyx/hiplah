"use client";

import { useEffect, useMemo, useState } from "react";
import {
  deriveCrossRate,
  formatFxRateDisplay,
  formatMajorNumber,
  SUPPORTED_CURRENCIES,
} from "@/lib/financeMath";
import {
  fetchLiveFxRates,
  readCachedFxRates,
  readStoredQuickForeignCurrency,
  saveCurrencyPreferences,
} from "@/lib/financeClientRates";
import { flushPendingCurrencyPreferences } from "@/lib/offline/financeSync";
import { useOnlineStatus } from "@/components/OfflineProvider";
import type { FxRatesResponse } from "@/lib/finance-types";

export type QuickCurrencyConverterProps = {
  baseCurrency: string;
  initialForeignCurrency?: string | null;
  customRates?: Record<string, number>;
  compact?: boolean;
  demoRates?: FxRatesResponse;
  onBaseCurrencyChange?: (code: string) => void;
  onUseInExpense?: (payload: {
    amount: string;
    currency: string;
    fxRate: number;
  }) => void;
  onForeignCurrencyChange?: (code: string) => void;
};

function defaultForeignFor(baseCurrency: string): string {
  if (baseCurrency === "USD") return "SGD";
  if (baseCurrency === "SGD") return "MYR";
  return "USD";
}

export default function QuickCurrencyConverter({
  baseCurrency,
  initialForeignCurrency,
  customRates,
  compact = false,
  demoRates,
  onBaseCurrencyChange,
  onUseInExpense,
  onForeignCurrencyChange,
}: QuickCurrencyConverterProps) {
  const [foreignCurrency, setForeignCurrency] = useState<string>(() => {
    const candidate =
      initialForeignCurrency ||
      (!demoRates ? readStoredQuickForeignCurrency(null) : null) ||
      defaultForeignFor(baseCurrency);
    return candidate === baseCurrency ? defaultForeignFor(baseCurrency) : candidate;
  });
  const [swapped, setSwapped] = useState(false);
  const [amountInput, setAmountInput] = useState("100");
  const [customRateInput, setCustomRateInput] = useState("");
  const [showCustomRate, setShowCustomRate] = useState(false);
  const [ratesData, setRatesData] = useState<FxRatesResponse | null>(() =>
    demoRates ?? readCachedFxRates(),
  );
  const [loadingRates, setLoadingRates] = useState(
    () => !demoRates && readCachedFxRates() === null,
  );
  const [offlineFallback, setOfflineFallback] = useState(false);
  const online = useOnlineStatus();

  useEffect(() => {
    if (demoRates) return;
    if (online) {
      void flushPendingCurrencyPreferences();
    }
  }, [demoRates, online]);

  useEffect(() => {
    if (demoRates) return;
    let active = true;
    fetchLiveFxRates(false)
      .then(({ data, fromCache }) => {
        if (!active) return;
        if (data) setRatesData(data);
        setOfflineFallback(fromCache && !navigator.onLine);
      })
      .finally(() => {
        if (active) setLoadingRates(false);
      });
    return () => {
      active = false;
    };
  }, [demoRates]);

  const fromCurrency = swapped ? baseCurrency : foreignCurrency;
  const toCurrency = swapped ? foreignCurrency : baseCurrency;

  // Compute effective rate: 1 unit of fromCurrency = rate units of toCurrency
  const { effectiveRate, rateSource } = useMemo(() => {
    const manual = Number(customRateInput);
    if (customRateInput.trim() && Number.isFinite(manual) && manual > 0) {
      return { effectiveRate: manual, rateSource: "Custom rate" as const };
    }
    if (fromCurrency === toCurrency) {
      return { effectiveRate: 1, rateSource: "Same currency" as const };
    }
    // Check tracker custom rate override (stored as 1 foreign = rate base)
    if (customRates) {
      if (!swapped && customRates[foreignCurrency] > 0) {
        return {
          effectiveRate: customRates[foreignCurrency],
          rateSource: "Tracker rate" as const,
        };
      }
      if (swapped && customRates[foreignCurrency] > 0) {
        return {
          effectiveRate: 1 / customRates[foreignCurrency],
          rateSource: "Tracker rate" as const,
        };
      }
    }
    if (ratesData?.rates) {
      const cross = deriveCrossRate(ratesData.rates, fromCurrency, toCurrency);
      if (cross !== null) {
        return { effectiveRate: cross, rateSource: "Live rate" as const };
      }
    }
    return { effectiveRate: null, rateSource: "Unavailable" as const };
  }, [
    customRateInput,
    customRates,
    foreignCurrency,
    fromCurrency,
    ratesData,
    swapped,
    toCurrency,
  ]);

  const numericAmount = Number(amountInput.replace(/,/g, ""));
  const convertedValue =
    Number.isFinite(numericAmount) && numericAmount >= 0 && effectiveRate !== null
      ? numericAmount * effectiveRate
      : null;

  function handleForeignChange(nextCode: string) {
    setForeignCurrency(nextCode);
    setCustomRateInput("");
    onForeignCurrencyChange?.(nextCode);
    if (!demoRates) {
      void saveCurrencyPreferences({ quick_converter_currency: nextCode });
    }
  }

  function handleBaseChange(nextCode: string) {
    if (!onBaseCurrencyChange) return;
    if (nextCode === foreignCurrency) {
      const nextForeign =
        baseCurrency !== nextCode ? baseCurrency : defaultForeignFor(nextCode);
      setForeignCurrency(nextForeign);
      onForeignCurrencyChange?.(nextForeign);
      if (!demoRates) {
        void saveCurrencyPreferences({ quick_converter_currency: nextForeign });
      }
    }
    setCustomRateInput("");
    onBaseCurrencyChange(nextCode);
  }

  function handleSwap() {
    setSwapped((current) => !current);
    setCustomRateInput("");
  }

  async function handleRefreshRates() {
    setLoadingRates(true);
    const { data, fromCache } = await fetchLiveFxRates(true);
    if (data) setRatesData(data);
    setOfflineFallback(fromCache && !navigator.onLine);
    setLoadingRates(false);
  }

  function handleUseExpense() {
    if (!onUseInExpense || effectiveRate === null) return;
    // Expense entry expects rate as 1 unit of expenseCurrency = fxRate units of baseCurrency
    const expenseCurrency = fromCurrency;
    const fxRateToBase =
      expenseCurrency === baseCurrency
        ? 1
        : swapped
          ? 1 / effectiveRate
          : effectiveRate;
    onUseInExpense({
      amount: amountInput.trim() || "",
      currency: expenseCurrency,
      fxRate: fxRateToBase,
    });
  }

  return (
    <div className={`finance-fx-card ${compact ? "is-compact" : ""}`}>
      <div className="finance-fx-grid">
        <div className="finance-fx-field">
          <label className="finance-field-label" htmlFor="fx-from-amount">
            Amount ({fromCurrency})
          </label>
          <div className="finance-fx-input-row">
            <input
              id="fx-from-amount"
              className="finance-input finance-fx-amount-input"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(event) => setAmountInput(event.target.value)}
              placeholder="0.00"
            />
            {!swapped ? (
              <div className="finance-fx-select-wrap">
                <span className="finance-fx-select-display" aria-hidden="true">
                  <span>{foreignCurrency}</span>
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </span>
                <select
                  className="finance-fx-select-native"
                  aria-label="Foreign currency"
                  value={foreignCurrency}
                  onChange={(event) => handleForeignChange(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code}
                    </option>
                  ))}
                </select>
              </div>
            ) : onBaseCurrencyChange ? (
              <div className="finance-fx-select-wrap finance-fx-base-select">
                <span className="finance-fx-select-display" aria-hidden="true">
                  <span>{baseCurrency}</span>
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </span>
                <select
                  className="finance-fx-select-native"
                  aria-label="Base currency"
                  title="Base currency"
                  value={baseCurrency}
                  onChange={(event) => handleBaseChange(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="finance-fx-base-pill" title="Your base currency">
                {baseCurrency}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className="finance-fx-swap-btn"
          aria-label="Swap conversion direction"
          title="Swap currencies"
          onClick={handleSwap}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path
              d="M4 7h11m0 0-3-3m3 3-3 3M16 13H5m0 0 3-3m-3 3 3 3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div className="finance-fx-field">
          <span className="finance-field-label">
            Converted ({toCurrency})
          </span>
          <div className="finance-fx-result-row">
            <div className="finance-fx-result-value" aria-live="polite">
              {convertedValue !== null
                ? `${toCurrency} ${formatMajorNumber(convertedValue, toCurrency)}`
                : "-"}
            </div>
            {swapped ? (
              <div className="finance-fx-select-wrap">
                <span className="finance-fx-select-display" aria-hidden="true">
                  <span>{foreignCurrency}</span>
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </span>
                <select
                  className="finance-fx-select-native"
                  aria-label="Foreign currency"
                  value={foreignCurrency}
                  onChange={(event) => handleForeignChange(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code}
                    </option>
                  ))}
                </select>
              </div>
            ) : onBaseCurrencyChange ? (
              <div className="finance-fx-select-wrap finance-fx-base-select">
                <span className="finance-fx-select-display" aria-hidden="true">
                  <span>{baseCurrency}</span>
                  <svg viewBox="0 0 16 16" width="14" height="14">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </span>
                <select
                  className="finance-fx-select-native"
                  aria-label="Base currency"
                  title="Base currency"
                  value={baseCurrency}
                  onChange={(event) => handleBaseChange(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="finance-fx-base-pill" title="Your base currency">
                {baseCurrency}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="finance-fx-meta-row">
        <div className="finance-fx-rate-summary">
          {effectiveRate !== null ? (
            (() => {
              const formattedRate = formatFxRateDisplay(
                effectiveRate,
                fromCurrency,
                toCurrency,
              );
              return (
                <span>
                  {formattedRate.unitLabel} ={" "}
                  <strong>{formattedRate.valueLabel}</strong> · {rateSource}
                  {!online || offlineFallback
                    ? ` · Offline rates${
                        ratesData?.updatedAt
                          ? ` · Updated ${ratesData.updatedAt.slice(0, 10)}`
                          : ""
                      }`
                    : ""}
                </span>
              );
            })()
          ) : (
            <span>
              {loadingRates ? "Loading live rates..." : "Rate unavailable"}
            </span>
          )}
        </div>

        <div className="finance-fx-meta-actions">
          <button
            type="button"
            className={`finance-fx-utility-btn ${showCustomRate ? "is-active" : ""}`}
            onClick={() => setShowCustomRate((v) => !v)}
          >
            {showCustomRate ? "Hide custom rate" : "Custom rate"}
          </button>
          {!demoRates && (
            <button
              type="button"
              className="finance-fx-utility-btn"
              disabled={loadingRates}
              onClick={handleRefreshRates}
            >
              {loadingRates ? "Refreshing..." : "Refresh"}
            </button>
          )}
          {onUseInExpense && (
            <button
              type="button"
              className="finance-accent-btn-sm"
              onClick={handleUseExpense}
              disabled={effectiveRate === null}
            >
              Use in new expense
            </button>
          )}
        </div>
      </div>

      {showCustomRate && (
        <div className="finance-fx-custom-row">
          <label htmlFor="fx-custom-rate-input">
            Override rate (1 {fromCurrency} in {toCurrency})
          </label>
          <div className="finance-fx-custom-input-wrap">
            <input
              id="fx-custom-rate-input"
              className="finance-input"
              type="text"
              inputMode="decimal"
              value={customRateInput}
              onChange={(event) => setCustomRateInput(event.target.value)}
              placeholder={
                effectiveRate !== null
                  ? effectiveRate < 0.01
                    ? effectiveRate.toPrecision(4)
                    : effectiveRate.toFixed(4)
                  : "e.g. 0.305"
              }
            />
            {customRateInput && (
              <button
                type="button"
                className="finance-text-btn"
                onClick={() => setCustomRateInput("")}
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      <div className="finance-fx-attribution">
        <a
          href="https://www.exchangerate-api.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Rates by Exchange Rate API
        </a>
      </div>
    </div>
  );
}
