"""
AI Strategy Engine — Three independent trading strategies.

Each strategy receives an OHLCV DataFrame and returns a SignalOutput
containing: signal_type, confidence, reasoning, indicators, stop_loss, take_profit.
"""
import logging
from dataclasses import dataclass
from typing import Optional

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)


@dataclass
class SignalOutput:
    signal_type: Optional[str]   # "BUY" | "SELL" | None
    confidence: float             # 0-100
    reasoning: str
    indicators: dict
    stop_loss_pct: float         # e.g. 0.02 = 2%
    take_profit_pct: float       # e.g. 0.04 = 4%
    strategy: str


def _build_df(ohlcv: list[list]) -> pd.DataFrame:
    df = pd.DataFrame(ohlcv, columns=["timestamp", "open", "high", "low", "close", "volume"])
    df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
    for col in ["open", "high", "low", "close", "volume"]:
        df[col] = df[col].astype(float)
    return df


# ─── Strategy 1: Momentum (EMA Crossover + RSI + Volume) ────────────────────
class MomentumStrategy:
    NAME = "Momentum"
    MIN_ROWS = 30

    def generate_signal(self, ohlcv: list[list]) -> SignalOutput:
        no_signal = SignalOutput(
            signal_type=None, confidence=0.0, reasoning="Insufficient data",
            indicators={}, stop_loss_pct=0.02, take_profit_pct=0.04, strategy=self.NAME
        )
        if len(ohlcv) < self.MIN_ROWS:
            return no_signal

        df = _build_df(ohlcv)

        # ── RSI(14) ──────────────────────
        delta = df["close"].diff()
        gain = delta.clip(lower=0)
        loss = (-delta).clip(lower=0)
        avg_gain = gain.ewm(com=13, adjust=False).mean()
        avg_loss = loss.ewm(com=13, adjust=False).mean()
        rs = avg_gain / avg_loss.replace(0, np.nan)
        rsi = 100 - (100 / (1 + rs))
        current_rsi = float(rsi.iloc[-1])

        # ── EMA 9 / 21 ───────────────────
        ema9 = df["close"].ewm(span=9, adjust=False).mean()
        ema21 = df["close"].ewm(span=21, adjust=False).mean()
        prev_above = float(ema9.iloc[-2]) > float(ema21.iloc[-2])
        curr_above = float(ema9.iloc[-1]) > float(ema21.iloc[-1])

        # ── Volume ratio ──────────────────
        avg_vol = float(df["volume"].iloc[-20:].mean())
        curr_vol = float(df["volume"].iloc[-1])
        vol_ratio = curr_vol / avg_vol if avg_vol > 0 else 1.0

        indicators = {
            "rsi_14": round(current_rsi, 2),
            "ema_9": round(float(ema9.iloc[-1]), 4),
            "ema_21": round(float(ema21.iloc[-1]), 4),
            "volume_ratio": round(vol_ratio, 2),
            "ema_cross": "bullish" if curr_above else "bearish",
        }

        # ── BUY Signal: EMA9 crosses above EMA21, RSI >50, volume spike ──
        if not prev_above and curr_above and current_rsi > 50 and vol_ratio > 1.2:
            rsi_contrib = min(20, (current_rsi - 50) * 0.6)
            vol_contrib = min(15, (vol_ratio - 1.2) * 15)
            confidence = round(min(92, 55 + rsi_contrib + vol_contrib), 1)
            reasoning = (
                f"EMA9 ({indicators['ema_9']:.0f}) crossed above EMA21 ({indicators['ema_21']:.0f}) "
                f"— a bullish crossover. RSI at {current_rsi:.1f} (above 50) confirms upward momentum. "
                f"Volume is {vol_ratio:.1f}× the 20-period average, validating the move."
            )
            return SignalOutput(
                signal_type="BUY", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=0.02, take_profit_pct=0.04,
                strategy=self.NAME
            )

        # ── SELL Signal: EMA9 crosses below EMA21, RSI <50, volume spike ──
        if prev_above and not curr_above and current_rsi < 50 and vol_ratio > 1.2:
            rsi_contrib = min(20, (50 - current_rsi) * 0.6)
            vol_contrib = min(15, (vol_ratio - 1.2) * 15)
            confidence = round(min(92, 55 + rsi_contrib + vol_contrib), 1)
            reasoning = (
                f"EMA9 ({indicators['ema_9']:.0f}) crossed below EMA21 ({indicators['ema_21']:.0f}) "
                f"— a bearish crossover. RSI at {current_rsi:.1f} (below 50) confirms downward pressure. "
                f"Volume spike of {vol_ratio:.1f}× average suggests strong selling interest."
            )
            return SignalOutput(
                signal_type="SELL", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=0.02, take_profit_pct=0.04,
                strategy=self.NAME
            )

        return SignalOutput(
            signal_type=None, confidence=0.0,
            reasoning=f"No crossover. RSI={current_rsi:.1f}, Vol ratio={vol_ratio:.2f}",
            indicators=indicators, stop_loss_pct=0.02, take_profit_pct=0.04,
            strategy=self.NAME
        )


# ─── Strategy 2: Breakout (Bollinger Bands + ATR) ───────────────────────────
class BreakoutStrategy:
    NAME = "Breakout"
    MIN_ROWS = 25

    def generate_signal(self, ohlcv: list[list]) -> SignalOutput:
        no_signal = SignalOutput(
            signal_type=None, confidence=0.0, reasoning="Insufficient data",
            indicators={}, stop_loss_pct=0.025, take_profit_pct=0.05, strategy=self.NAME
        )
        if len(ohlcv) < self.MIN_ROWS:
            return no_signal

        df = _build_df(ohlcv)
        close = df["close"]

        # ── Bollinger Bands(20, 2) ────────────────────────────────
        period = 20
        sma = close.rolling(period).mean()
        std = close.rolling(period).std()
        upper = sma + 2 * std
        lower = sma - 2 * std
        band_width = float((upper.iloc[-1] - lower.iloc[-1]) / sma.iloc[-1])

        curr_close = float(close.iloc[-1])
        prev_close = float(close.iloc[-2])
        curr_upper = float(upper.iloc[-1])
        curr_lower = float(lower.iloc[-1])
        curr_sma = float(sma.iloc[-1])

        # ── ATR(14) ───────────────────────────────────────────────
        high_low = df["high"] - df["low"]
        high_pc = (df["high"] - close.shift(1)).abs()
        low_pc = (df["low"] - close.shift(1)).abs()
        tr = pd.concat([high_low, high_pc, low_pc], axis=1).max(axis=1)
        atr = float(tr.ewm(span=14, adjust=False).mean().iloc[-1])

        # ── Volume confirmation ───────────────────────────────────
        avg_vol = float(df["volume"].iloc[-20:].mean())
        curr_vol = float(df["volume"].iloc[-1])
        vol_ratio = curr_vol / avg_vol if avg_vol > 0 else 1.0

        indicators = {
            "bollinger_upper": round(curr_upper, 4),
            "bollinger_lower": round(curr_lower, 4),
            "bollinger_mid": round(curr_sma, 4),
            "band_width_pct": round(band_width * 100, 2),
            "atr": round(atr, 4),
            "volume_ratio": round(vol_ratio, 2),
        }

        # ── BUY: Price breaks above upper band with volume ──────────
        if prev_close < curr_upper and curr_close > curr_upper and vol_ratio > 1.4:
            breakout_strength = (curr_close - curr_upper) / curr_upper * 100
            confidence = round(min(90, 58 + breakout_strength * 10 + min(15, (vol_ratio - 1.4) * 20)), 1)
            stop_pct = max(0.02, atr / curr_close * 1.5)
            take_pct = max(0.04, band_width * 0.5)
            reasoning = (
                f"Price ({curr_close:.2f}) broke above Bollinger upper band ({curr_upper:.2f}). "
                f"Band width is {band_width*100:.2f}% — compression precedes expansion. "
                f"Volume {vol_ratio:.1f}× average confirms institutional buying. "
                f"ATR-based stop set at {stop_pct*100:.1f}%."
            )
            return SignalOutput(
                signal_type="BUY", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=stop_pct, take_profit_pct=take_pct,
                strategy=self.NAME
            )

        # ── SELL: Price breaks below lower band with volume ─────────
        if prev_close > curr_lower and curr_close < curr_lower and vol_ratio > 1.4:
            breakout_strength = (curr_lower - curr_close) / curr_lower * 100
            confidence = round(min(90, 58 + breakout_strength * 10 + min(15, (vol_ratio - 1.4) * 20)), 1)
            stop_pct = max(0.02, atr / curr_close * 1.5)
            take_pct = max(0.04, band_width * 0.5)
            reasoning = (
                f"Price ({curr_close:.2f}) broke below Bollinger lower band ({curr_lower:.2f}). "
                f"Band width: {band_width*100:.2f}%. High volume ({vol_ratio:.1f}×) confirms "
                f"strong bearish momentum. ATR stop set at {stop_pct*100:.1f}%."
            )
            return SignalOutput(
                signal_type="SELL", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=stop_pct, take_profit_pct=take_pct,
                strategy=self.NAME
            )

        return SignalOutput(
            signal_type=None, confidence=0.0,
            reasoning=f"No breakout. Band width: {band_width*100:.2f}%, Vol ratio: {vol_ratio:.2f}",
            indicators=indicators, stop_loss_pct=0.025, take_profit_pct=0.05,
            strategy=self.NAME
        )


# ─── Strategy 3: Mean Reversion (Z-Score + RSI Extremes) ────────────────────
class MeanReversionStrategy:
    NAME = "MeanReversion"
    MIN_ROWS = 25

    def generate_signal(self, ohlcv: list[list]) -> SignalOutput:
        no_signal = SignalOutput(
            signal_type=None, confidence=0.0, reasoning="Insufficient data",
            indicators={}, stop_loss_pct=0.015, take_profit_pct=0.03, strategy=self.NAME
        )
        if len(ohlcv) < self.MIN_ROWS:
            return no_signal

        df = _build_df(ohlcv)
        close = df["close"]

        # ── Z-Score(20) ──────────────────────────────────────────────
        period = 20
        rolling_mean = close.rolling(period).mean()
        rolling_std = close.rolling(period).std()
        z_score = float(((close - rolling_mean) / rolling_std).iloc[-1])
        curr_mean = float(rolling_mean.iloc[-1])
        curr_close = float(close.iloc[-1])

        # ── RSI(14) ──────────────────────────────────────────────────
        delta = close.diff()
        gain = delta.clip(lower=0)
        loss = (-delta).clip(lower=0)
        avg_gain = gain.ewm(com=13, adjust=False).mean()
        avg_loss = loss.ewm(com=13, adjust=False).mean()
        rs = avg_gain / avg_loss.replace(0, np.nan)
        rsi = float((100 - (100 / (1 + rs))).iloc[-1])

        # ── Stochastic %K ─────────────────────────────────────────────
        lowest_low = df["low"].rolling(14).min()
        highest_high = df["high"].rolling(14).max()
        stoch_k = float(((close - lowest_low) / (highest_high - lowest_low) * 100).iloc[-1])

        deviation_pct = (curr_close - curr_mean) / curr_mean * 100

        indicators = {
            "z_score": round(z_score, 3),
            "rolling_mean": round(curr_mean, 4),
            "deviation_pct": round(deviation_pct, 2),
            "rsi_14": round(rsi, 2),
            "stoch_k": round(stoch_k, 2),
        }

        # ── BUY: Oversold — z-score < -1.8 and RSI < 38 ──────────────
        if z_score < -1.8 and rsi < 38:
            z_contrib = min(25, abs(z_score + 1.8) * 12)
            rsi_contrib = min(15, (38 - rsi) * 0.8)
            confidence = round(min(88, 52 + z_contrib + rsi_contrib), 1)
            mean_target_pct = abs(deviation_pct) / 100
            reasoning = (
                f"Price is {abs(deviation_pct):.2f}% below its 20-period mean — statistically oversold "
                f"(Z-score: {z_score:.2f}). RSI at {rsi:.1f} confirms extreme selling. "
                f"Mean reversion favors a bounce toward {curr_mean:.2f}."
            )
            return SignalOutput(
                signal_type="BUY", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=0.015, take_profit_pct=max(0.025, mean_target_pct * 0.8),
                strategy=self.NAME
            )

        # ── SELL: Overbought — z-score > 1.8 and RSI > 62 ───────────
        if z_score > 1.8 and rsi > 62:
            z_contrib = min(25, abs(z_score - 1.8) * 12)
            rsi_contrib = min(15, (rsi - 62) * 0.8)
            confidence = round(min(88, 52 + z_contrib + rsi_contrib), 1)
            mean_target_pct = abs(deviation_pct) / 100
            reasoning = (
                f"Price is {deviation_pct:.2f}% above its 20-period mean — statistically overbought "
                f"(Z-score: {z_score:.2f}). RSI at {rsi:.1f} signals extreme buying. "
                f"Mean reversion favors a pullback toward {curr_mean:.2f}."
            )
            return SignalOutput(
                signal_type="SELL", confidence=confidence, reasoning=reasoning,
                indicators=indicators, stop_loss_pct=0.015, take_profit_pct=max(0.025, mean_target_pct * 0.8),
                strategy=self.NAME
            )

        return SignalOutput(
            signal_type=None, confidence=0.0,
            reasoning=f"Price near mean. Z-score: {z_score:.2f}, RSI: {rsi:.1f}",
            indicators=indicators, stop_loss_pct=0.015, take_profit_pct=0.03,
            strategy=self.NAME
        )


# ─── Engine Facade ───────────────────────────────────────────────────────────
class AIEngine:
    """Runs all three strategies and returns actionable signals."""

    def __init__(self):
        self.strategies: list = [
            MomentumStrategy(),
            BreakoutStrategy(),
            MeanReversionStrategy(),
        ]

    def run_all(self, symbol: str, ohlcv: list[list]) -> list[SignalOutput]:
        """Run all strategies; return ALL signals including HOLD (signal_type=None).
        M3: Callers are responsible for filtering actionable signals."""
        results = []
        for strategy in self.strategies:
            try:
                signal = strategy.generate_signal(ohlcv)
                results.append(signal)  # Include ALL — even signal_type=None (HOLD)
            except Exception as e:
                logger.error(f"Strategy {strategy.NAME} error for {symbol}: {e}")
        return results


ai_engine = AIEngine()
