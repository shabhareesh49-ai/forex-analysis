import { getInstrumentSpec } from "@/lib/constants/instruments";
import type { InstrumentSymbol } from "@/types/market";

export interface PositionSizingInput {
  accountBalance: number;
  riskPerTradePct: number;
  entryPrice: number;
  stopLossPrice: number;
  symbol: InstrumentSymbol;
}

export interface PositionSizingResult {
  riskAmount: number;
  stopDistancePrice: number;
  stopDistancePips: number;
  units: number;
  standardLots: number;
  pipValuePerUnit: number;
}

/**
 * Calculate position size in base units and standard lots based on account risk.
 * Uses approximate quote-to-USD conversion for non-USD quote pairs when no live FX
 * cross rate is passed (documented clearly for USD/JPY, USD/CAD, USD/CHF).
 */
export function calculatePositionSize(
  input: PositionSizingInput,
  quoteToUsdRate?: number
): PositionSizingResult {
  const { accountBalance, riskPerTradePct, entryPrice, stopLossPrice, symbol } = input;
  const spec = getInstrumentSpec(symbol);

  if (
    !Number.isFinite(accountBalance) ||
    accountBalance <= 0 ||
    !Number.isFinite(riskPerTradePct) ||
    riskPerTradePct <= 0 ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0
  ) {
    return {
      riskAmount: 0,
      stopDistancePrice: 0,
      stopDistancePips: 0,
      units: 0,
      standardLots: 0,
      pipValuePerUnit: 0,
    };
  }

  const stopDistancePrice = Math.abs(entryPrice - stopLossPrice);
  if (stopDistancePrice === 0) {
    return {
      riskAmount: 0,
      stopDistancePrice: 0,
      stopDistancePips: 0,
      units: 0,
      standardLots: 0,
      pipValuePerUnit: 0,
    };
  }

  const riskAmount = accountBalance * (riskPerTradePct / 100);
  const stopDistancePips = stopDistancePrice / spec.pipSize;

  // For XXX/USD and XAU/USD, PnL per 1 unit = price move directly in USD.
  // For USD/XXX (base = USD), PnL in USD per 1 unit ≈ price move / currentPrice.
  const conversionToUsd =
    quoteToUsdRate && quoteToUsdRate > 0
      ? quoteToUsdRate
      : spec.quote === "USD"
        ? 1
        : 1 / entryPrice;

  const lossPerUnitUsd = stopDistancePrice * conversionToUsd;
  const units = lossPerUnitUsd > 0 ? riskAmount / lossPerUnitUsd : 0;
  const standardLots = units / spec.contractSize;
  const pipValuePerUnit = spec.pipSize * conversionToUsd;

  return {
    riskAmount,
    stopDistancePrice,
    stopDistancePips,
    units,
    standardLots,
    pipValuePerUnit,
  };
}
