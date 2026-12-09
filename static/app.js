/**
 * BingX Trade Terminal / Trade Dashboard Frontend Application
 * Conforms to PRD.md Section 11, 12, 13 and SYSTEM_DESIGN.md Section 9.
 */

(function () {
  const CUTOFF_DATE = "2026-09-14";

  // Application State (SYSTEM_DESIGN.md Section 9)
  const state = {
    from: CUTOFF_DATE,
    to: getIstToday(),
    allPositions: [],
    symbolFilter: "",
    sideFilter: "ALL", // "ALL", "LONG", "SHORT"
    balance: null,
    meta: null,
    derived: null,
    syncPolling: null,
    isSyncing: false,
    chartInstance: null,
    tradeChartInstance: null,
    calendarYear: null,
    calendarMonth: null, // 1-indexed (1=Jan, 12=Dec)
    currency: localStorage.getItem("preferred_currency") || "USDT", // "USDT" or "INR"
    inrRate: parseFloat(localStorage.getItem("inr_rate")) || 89.0, // USDT/INR exchange rate
    metricsBasis: localStorage.getItem("metrics_basis") === "day" ? "day" : "trade", // "trade" or "day"
  };

  // ---------------------------------------------------------------------------
  // Date & Formatting Helpers
  // ---------------------------------------------------------------------------

  /** Returns today's date formatted as YYYY-MM-DD in IST (UTC+05:30) */
  function getIstToday() {
    const istTime = new Date(Date.now() + 5.5 * 3600 * 1000);
    return istTime.toISOString().slice(0, 10);
  }

  /** Formats epoch milliseconds to YYYY-MM-DD in IST (Internal dictionary key) */
  function fmtIstDateOnly(epochMs) {
    if (!epochMs) return null;
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date(epochMs));

      const map = {};
      parts.forEach((p) => {
        map[p.type] = p.value;
      });
      return `${map.year}-${map.month}-${map.day}`;
    } catch (e) {
      const istDate = new Date(epochMs + 5.5 * 3600 * 1000);
      return istDate.toISOString().slice(0, 10);
    }
  }

  /** Formats epoch milliseconds to DD/MM/YY HH:mm:ss IST */
  function fmtIst(epochMs) {
    if (!epochMs) return "—";
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).formatToParts(new Date(epochMs));

      const map = {};
      parts.forEach((p) => {
        map[p.type] = p.value;
      });
      return `${map.day}/${map.month}/${map.year} ${map.hour}:${map.minute}:${map.second}`;
    } catch (e) {
      const istDate = new Date(epochMs + 5.5 * 3600 * 1000);
      const iso = istDate.toISOString();
      return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)} ${iso.slice(11, 19)}`;
    }
  }

  /** Formats epoch milliseconds to DD/MM/YY HH:mm IST */
  function fmtIstShort(epochMs) {
    if (!epochMs) return "Never";
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date(epochMs));

      const map = {};
      parts.forEach((p) => {
        map[p.type] = p.value;
      });
      return `${map.day}/${map.month}/${map.year} ${map.hour}:${map.minute} IST`;
    } catch (e) {
      const istDate = new Date(epochMs + 5.5 * 3600 * 1000);
      const iso = istDate.toISOString();
      return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)} ${iso.slice(11, 16)} IST`;
    }
  }

  /** Formats number with thousand separators and maximum decimal digits */
  function fmtNum(val, maxDecimals = 4) {
    if (val === null || val === undefined || isNaN(val)) return "—";
    return Number(val).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxDecimals,
    });
  }

  // ---------------------------------------------------------------------------
  // Currency Conversion & Management (USDT <-> INR)
  // ---------------------------------------------------------------------------

  /** Converts USDT amount to selected currency (USDT or INR) */
  function toDisplayVal(usdtVal) {
    if (usdtVal === null || usdtVal === undefined || isNaN(usdtVal)) return null;
    return state.currency === "INR" ? usdtVal * state.inrRate : usdtVal;
  }

  /** Returns active currency label (USDT or INR) */
  function getCurrencyUnit() {
    return state.currency === "INR" ? "INR" : "USDT";
  }

  /** Returns currency prefix (₹ for INR, empty for USDT) */
  function getCurrencyPrefix() {
    return state.currency === "INR" ? "₹" : "";
  }

  /** Returns standard decimals for active currency (2 for INR, 4 for USDT) */
  function getCurrencyDecimals() {
    return state.currency === "INR" ? 2 : 4;
  }

  /** Fetches latest USDT/INR exchange rate from free API with fallback */
  async function fetchInrRate() {
    const rateBadge = document.getElementById("inr-rate-badge");
    try {
      // 1. Try CoinGecko tether INR price
      const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=inr");
      if (res.ok) {
        const data = await res.json();
        if (data && data.tether && data.tether.inr) {
          state.inrRate = Number(data.tether.inr);
          localStorage.setItem("inr_rate", String(state.inrRate));
        }
      } else {
        // 2. Fallback to Open Exchange Rates API
        const res2 = await fetch("https://open.er-api.com/v6/latest/USD");
        if (res2.ok) {
          const data2 = await res2.json();
          if (data2 && data2.rates && data2.rates.INR) {
            state.inrRate = Number(data2.rates.INR);
            localStorage.setItem("inr_rate", String(state.inrRate));
          }
        }
      }
    } catch (err) {
      console.warn("Could not fetch live USDT/INR rate, using fallback rate:", state.inrRate, err);
    } finally {
      if (rateBadge) {
        rateBadge.textContent = `1$ ≈ ₹${state.inrRate.toFixed(2)}`;
      }
    }
  }

  const TOGGLE_BTN_ACTIVE =
    "px-2.5 py-1 rounded-lg font-semibold transition-all bg-emerald-500/20 text-emerald-400 border border-emerald-500/30";
  const TOGGLE_BTN_INACTIVE =
    "px-2.5 py-1 rounded-lg font-semibold transition-all text-neutral-400 hover:text-white border border-transparent";

  function applyToggleStyles(activeBtn, inactiveBtn) {
    if (activeBtn) activeBtn.className = TOGGLE_BTN_ACTIVE;
    if (inactiveBtn) inactiveBtn.className = TOGGLE_BTN_INACTIVE;
  }

  function updateCurrencyUI() {
    const usdtBtn = document.getElementById("curr-usdt-btn");
    const inrBtn = document.getElementById("curr-inr-btn");
    const rateBadge = document.getElementById("inr-rate-badge");

    if (rateBadge && state.inrRate) {
      rateBadge.textContent = `1$ ≈ ₹${state.inrRate.toFixed(2)}`;
    }

    if (usdtBtn && inrBtn) {
      if (state.currency === "INR") {
        applyToggleStyles(inrBtn, usdtBtn);
      } else {
        applyToggleStyles(usdtBtn, inrBtn);
      }
    }

    // Update static card unit badges
    document.querySelectorAll(".currency-unit-label").forEach((el) => {
      el.textContent = state.currency === "INR" ? "INR" : "USDT";
    });
  }

  function updateBasisUI() {
    const tradeBtn = document.getElementById("basis-trade-btn");
    const dayBtn = document.getElementById("basis-day-btn");
    if (tradeBtn && dayBtn) {
      if (state.metricsBasis === "day") {
        applyToggleStyles(dayBtn, tradeBtn);
      } else {
        applyToggleStyles(tradeBtn, dayBtn);
      }
    }
  }

  function setMetricsBasis(basis) {
    const normalized = basis === "day" ? "day" : "trade";
    if (state.metricsBasis === normalized) return;
    state.metricsBasis = normalized;
    localStorage.setItem("metrics_basis", normalized);
    updateBasisUI();

    if (state.derived && state.derived.metricsByBasis) {
      state.derived.metrics = state.derived.metricsByBasis[normalized];
      renderMetrics(state.derived.metrics, state.allPositions);
    }
  }

  function setupBasisToggle() {
    const tradeBtn = document.getElementById("basis-trade-btn");
    const dayBtn = document.getElementById("basis-day-btn");

    if (tradeBtn) {
      tradeBtn.addEventListener("click", () => setMetricsBasis("trade"));
    }
    if (dayBtn) {
      dayBtn.addEventListener("click", () => setMetricsBasis("day"));
    }

    updateBasisUI();
  }

  function setCurrency(currency) {
    if (state.currency === currency) return;
    state.currency = currency;
    localStorage.setItem("preferred_currency", currency);
    updateCurrencyUI();

    // Re-render UI components with new currency
    if (state.balance) renderBalance(state.balance);
    if (state.derived) {
      renderMetrics(state.derived.metrics, state.allPositions);
      renderChart(state.derived.dailySeries);
      renderTradeBarChart(state.derived.dailySeries);
      renderCalendar(state.derived.calendar);
    }
    renderTable(state.allPositions);
  }

  function setupCurrencyToggle() {
    const usdtBtn = document.getElementById("curr-usdt-btn");
    const inrBtn = document.getElementById("curr-inr-btn");

    if (usdtBtn) {
      usdtBtn.addEventListener("click", () => setCurrency("USDT"));
    }
    if (inrBtn) {
      inrBtn.addEventListener("click", () => setCurrency("INR"));
    }

    updateCurrencyUI();
  }

  // ---------------------------------------------------------------------------
  // Metric Computations (PRD Section 13)
  // ---------------------------------------------------------------------------

  /** Win rate: wins / total × 100 (breakevens count as non-wins) */
  function computeWinRateFromPnls(pnls) {
    if (!pnls || pnls.length === 0) return null;
    let wins = 0;
    for (const v of pnls) {
      if (v > 0) wins++;
    }
    return ((wins / pnls.length) * 100).toFixed(2) + "%";
  }

  function computeWinRate(positions) {
    if (!positions || positions.length === 0) return null;
    return computeWinRateFromPnls(positions.map((p) => p.net_pnl || 0));
  }

  /** Profit factor: Σ gains / |Σ losses| */
  function computeProfitFactorFromPnls(pnls) {
    if (!pnls || pnls.length === 0) return null;
    let gains = 0;
    let losses = 0;
    for (const v of pnls) {
      if (v > 0) gains += v;
      else if (v < 0) losses += Math.abs(v);
    }
    if (losses === 0 && gains > 0) return "∞";
    if (losses === 0 && gains === 0) return null;
    const pf = gains / losses;
    return pf.toFixed(2).replace(/\.?0+$/, "");
  }

  function computeProfitFactor(positions) {
    if (!positions || positions.length === 0) return null;
    return computeProfitFactorFromPnls(positions.map((p) => p.net_pnl || 0));
  }

  /** Average PnL: sum(pnl) / count */
  function computeAvgPnlFromPnls(pnls) {
    if (!pnls || pnls.length === 0) return null;
    const totalPnl = pnls.reduce((acc, v) => acc + v, 0);
    return totalPnl / pnls.length;
  }

  function computeAvgPnl(positions) {
    if (!positions || positions.length === 0) return null;
    return computeAvgPnlFromPnls(positions.map((p) => p.net_pnl || 0));
  }

  /** Longest win and loss streaks from chronologically ordered PnL series (PRD Section 13.4) */
  function computeStreaksFromOrderedPnls(orderedPnls) {
    if (!orderedPnls || orderedPnls.length === 0) {
      return { win: null, loss: null };
    }

    let maxWin = 0;
    let maxLoss = 0;
    let curWin = 0;
    let curLoss = 0;

    for (const pnl of orderedPnls) {
      if (pnl > 0) {
        curWin += 1;
        curLoss = 0;
      } else if (pnl < 0) {
        curLoss += 1;
        curWin = 0;
      }
      // Breakeven (pnl === 0) is skipped without resetting streaks
      if (curWin > maxWin) maxWin = curWin;
      if (curLoss > maxLoss) maxLoss = curLoss;
    }

    return { win: maxWin, loss: maxLoss };
  }

  function computeLongestStreaks(positions) {
    if (!positions || positions.length === 0) {
      return { win: null, loss: null };
    }
    const sorted = [...positions].sort((a, b) => (a.close_time || 0) - (b.close_time || 0));
    return computeStreaksFromOrderedPnls(sorted.map((t) => t.net_pnl || 0));
  }

  /** Daily series aggregation for Daily Net PnL Bar Chart & Daily Cumulative Curve */
  function computeDailySeries(positions) {
    if (!positions || positions.length === 0) {
      return [];
    }

    const dailyMap = {};
    for (const p of positions) {
      if (!p.close_time) continue;
      const dateStr = fmtIstDateOnly(p.close_time);
      if (!dateStr) continue;

      if (!dailyMap[dateStr]) {
        dailyMap[dateStr] = {
          date: dateStr,
          netPnl: 0,
          grossPnl: 0,
          fees: 0,
          count: 0,
          wins: 0,
          losses: 0,
          trades: [],
        };
      }
      const net = p.net_pnl || 0;
      dailyMap[dateStr].netPnl += net;
      dailyMap[dateStr].grossPnl += p.gross_pnl || 0;
      dailyMap[dateStr].fees += p.fees || 0;
      dailyMap[dateStr].count += 1;
      if (net > 0) dailyMap[dateStr].wins += 1;
      else if (net < 0) dailyMap[dateStr].losses += 1;
      dailyMap[dateStr].trades.push(p);
    }

    const dates = Object.keys(dailyMap).sort();
    let runningCum = 0;
    const series = [];

    for (const d of dates) {
      const item = dailyMap[d];
      runningCum += item.netPnl;
      item.cumPnl = runningCum;

      const [year, month, day] = d.split("-").map(Number);
      const dt = new Date(Date.UTC(year, month - 1, day));
      item.label = dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      item.fullLabel = dt.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

      series.push(item);
    }

    return series;
  }

  /** Cumulative PnL points (Daily granularity) */
  function computeCumulativePoints(positions) {
    return computeDailySeries(positions);
  }

  /** Calendar daily PnL mapping { "YYYY-MM-DD": { netPnl: number, count: number } } (PRD §13.6) */
  function computeCalendarData(positions) {
    const map = {};
    if (!positions) return map;

    for (const p of positions) {
      if (!p.close_time) continue;
      const dateStr = fmtIstDateOnly(p.close_time);
      if (!dateStr) continue;

      if (!map[dateStr]) {
        map[dateStr] = { netPnl: 0, count: 0 };
      }
      map[dateStr].netPnl += p.net_pnl || 0;
      map[dateStr].count += 1;
    }
    return map;
  }

  /** Max Drawdown (MDD) in USDT from chronologically ordered PnL series (Peak-to-Trough) */
  function computeMaxDrawdownFromOrderedPnls(orderedPnls) {
    if (!orderedPnls || orderedPnls.length === 0) return { val: null, peak: 0 };

    let running = 0;
    let peak = 0;
    let mdd = 0;

    for (const pnl of orderedPnls) {
      running += pnl;
      if (running > peak) {
        peak = running;
      }
      const dd = peak - running;
      if (dd > mdd) {
        mdd = dd;
      }
    }

    return { val: mdd, peak: peak };
  }

  function computeMaxDrawdown(positions) {
    if (!positions || positions.length === 0) return { val: null, peak: 0 };
    const sorted = [...positions].sort((a, b) => (a.close_time || 0) - (b.close_time || 0));
    return computeMaxDrawdownFromOrderedPnls(sorted.map((t) => t.net_pnl || 0));
  }

  /** Total Fees Paid, Fee Drag %, and per-trade / per-day averages */
  function computeFeeStats(positions, dailySeries) {
    if (!positions || positions.length === 0) {
      return { totalFees: null, grossProfit: null, feeDrag: null, avgPerTrade: null, avgPerDay: null };
    }

    let totalFees = 0;
    let grossProfit = 0;

    for (const p of positions) {
      totalFees += p.fees || 0;
      if (p.gross_pnl > 0) {
        grossProfit += p.gross_pnl;
      }
    }

    const feeDrag = grossProfit > 0 ? (totalFees / grossProfit) * 100 : null;
    const avgPerTrade = totalFees / positions.length;
    const dayCount = dailySeries && dailySeries.length > 0 ? dailySeries.length : 0;
    const avgPerDay = dayCount > 0 ? totalFees / dayCount : null;

    return { totalFees, grossProfit, feeDrag, avgPerTrade, avgPerDay };
  }

  /** Formats duration in milliseconds into a concise readable string */
  function fmtDuration(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return "—";
    const totalSec = Math.round(ms / 1000);
    if (totalSec < 60) return `${totalSec}s`;
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;

    if (days > 0) {
      return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    if (hours > 0) {
      return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    }
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }

  /** Average Trade Duration (Holding Time) across all, winning, and losing trades */
  function computeDurationStats(positions) {
    if (!positions || positions.length === 0) {
      return { avg: null, winAvg: null, lossAvg: null };
    }

    const valid = positions.filter((p) => p.open_time && p.close_time && p.close_time >= p.open_time);
    if (valid.length === 0) {
      return { avg: null, winAvg: null, lossAvg: null };
    }

    const totalDur = valid.reduce((acc, p) => acc + (p.close_time - p.open_time), 0);
    const avg = totalDur / valid.length;

    const wins = valid.filter((p) => p.net_pnl > 0);
    const winAvg = wins.length > 0 ? wins.reduce((acc, p) => acc + (p.close_time - p.open_time), 0) / wins.length : null;

    const losses = valid.filter((p) => p.net_pnl < 0);
    const lossAvg = losses.length > 0 ? losses.reduce((acc, p) => acc + (p.close_time - p.open_time), 0) / losses.length : null;

    return { avg, winAvg, lossAvg };
  }

  /** Average daily trade holding time across all, winning, and losing days */
  function computeDailyDurationStats(dailySeries) {
    if (!dailySeries || dailySeries.length === 0) {
      return { avg: null, winAvg: null, lossAvg: null };
    }

    const dayAverages = [];
    for (const day of dailySeries) {
      const valid = (day.trades || []).filter((p) => p.open_time && p.close_time && p.close_time >= p.open_time);
      if (valid.length === 0) continue;
      const dayAvg = valid.reduce((acc, p) => acc + (p.close_time - p.open_time), 0) / valid.length;
      dayAverages.push({ netPnl: day.netPnl, avgDur: dayAvg });
    }

    if (dayAverages.length === 0) {
      return { avg: null, winAvg: null, lossAvg: null };
    }

    const avg = dayAverages.reduce((acc, d) => acc + d.avgDur, 0) / dayAverages.length;
    const winDays = dayAverages.filter((d) => d.netPnl > 0);
    const winAvg = winDays.length > 0 ? winDays.reduce((acc, d) => acc + d.avgDur, 0) / winDays.length : null;
    const lossDays = dayAverages.filter((d) => d.netPnl < 0);
    const lossAvg = lossDays.length > 0 ? lossDays.reduce((acc, d) => acc + d.avgDur, 0) / lossDays.length : null;

    return { avg, winAvg, lossAvg };
  }

  /** Computes metrics object for either "trade" or "day" basis */
  function computeMetricsForBasis(positions, dailySeries, basis) {
    const isDay = basis === "day";
    const sortedTrades = [...(positions || [])].sort((a, b) => (a.close_time || 0) - (b.close_time || 0));
    const orderedPnls = isDay
      ? (dailySeries || []).map((d) => d.netPnl || 0)
      : sortedTrades.map((t) => t.net_pnl || 0);

    let wins = 0;
    let losses = 0;
    for (const v of orderedPnls) {
      if (v > 0) wins++;
      else if (v < 0) losses++;
    }

    const streaks = computeStreaksFromOrderedPnls(orderedPnls);
    return {
      basis: isDay ? "day" : "trade",
      wins: wins,
      losses: losses,
      totalCount: orderedPnls.length,
      winRate: computeWinRateFromPnls(orderedPnls),
      profitFactor: computeProfitFactorFromPnls(orderedPnls),
      avgPnl: computeAvgPnlFromPnls(orderedPnls),
      longestWin: streaks.win,
      longestLoss: streaks.loss,
      mdd: computeMaxDrawdownFromOrderedPnls(orderedPnls),
      fees: computeFeeStats(positions, dailySeries),
      duration: isDay ? computeDailyDurationStats(dailySeries) : computeDurationStats(positions),
    };
  }

  /** Master computation pipeline (SYSTEM_DESIGN.md Section 9) */
  function computeAll(positions) {
    const dailySeries = computeDailySeries(positions);
    const metricsByBasis = {
      trade: computeMetricsForBasis(positions, dailySeries, "trade"),
      day: computeMetricsForBasis(positions, dailySeries, "day"),
    };
    return {
      metrics: metricsByBasis[state.metricsBasis] || metricsByBasis.trade,
      metricsByBasis: metricsByBasis,
      dailySeries: dailySeries,
      chartPoints: dailySeries,
      calendar: computeCalendarData(positions),
    };
  }

  // ---------------------------------------------------------------------------
  // UI Renderers
  // ---------------------------------------------------------------------------

  function renderBalance(bal) {
    const balEl = document.getElementById("metric-balance");
    const subEl = document.getElementById("metric-balance-subtitle");
    if (!balEl || !subEl) return;

    if (!bal || bal.balance === null) {
      balEl.textContent = "—";
      subEl.textContent = "not synced yet";
      return;
    }

    const dispVal = toDisplayVal(bal.balance);
    const prefix = getCurrencyPrefix();
    const d = getCurrencyDecimals();
    balEl.textContent = `${prefix}${fmtNum(dispVal, d)}`;
    subEl.textContent = `as of ${fmtIstShort(bal.ts)}`;
  }

  function renderMetrics(metrics, positions) {
    const posList = positions || state.allPositions || [];
    const isDay = (metrics && metrics.basis ? metrics.basis : state.metricsBasis) === "day";
    const totalCount = metrics && metrics.totalCount !== undefined ? metrics.totalCount : posList.length;

    let wins = metrics && metrics.wins !== undefined ? metrics.wins : 0;
    let losses = metrics && metrics.losses !== undefined ? metrics.losses : 0;
    if (!metrics || metrics.wins === undefined) {
      posList.forEach((p) => {
        if (p.net_pnl > 0) wins++;
        else if (p.net_pnl < 0) losses++;
      });
    }

    // Win Rate & Radial indicator
    const wrEl = document.getElementById("metric-win-rate");
    const totalEl = document.getElementById("metric-total-trades");
    const subEl = document.getElementById("metric-win-rate-subtitle");
    const circleEl = document.getElementById("metric-win-rate-circle");

    const unitLabelPlural = isDay ? (totalCount === 1 ? "day" : "days") : (totalCount === 1 ? "trade" : "trades");
    if (wrEl) wrEl.textContent = metrics.winRate !== null ? metrics.winRate : "—";
    if (totalEl) totalEl.textContent = `${totalCount} ${unitLabelPlural}`;

    const winPct = totalCount > 0 ? ((wins / totalCount) * 100).toFixed(1) : "0";
    if (circleEl) {
      circleEl.setAttribute("stroke-dasharray", `${winPct}, 100`);
    }

    if (subEl) {
      if (totalCount > 0) {
        subEl.innerHTML = `
          <span class="text-emerald-400 font-medium">${wins}W</span>
          <span class="text-neutral-600">/</span>
          <span class="text-rose-400 font-medium">${losses}L</span>
          <span class="text-neutral-400 font-mono">(${winPct}%)</span>
        `;
      } else {
        subEl.innerHTML = `<span class="text-neutral-500">${isDay ? "green days / total days" : "wins / total trades"}</span>`;
      }
    }

    // Profit Factor
    const pfEl = document.getElementById("metric-profit-factor");
    const pfBadge = document.getElementById("metric-profit-factor-badge");
    const pfSub = document.getElementById("metric-profit-factor-subtitle");
    if (pfEl) pfEl.textContent = metrics.profitFactor !== null ? metrics.profitFactor : "—";
    if (pfBadge) {
      const numPf = parseFloat(metrics.profitFactor);
      if (metrics.profitFactor === "∞" || (!isNaN(numPf) && numPf >= 1.5)) {
        pfBadge.textContent = "> 1.5 Healthy";
        pfBadge.className = "px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 font-medium border border-emerald-500/20";
      } else {
        pfBadge.textContent = "Normal";
        pfBadge.className = "px-1.5 py-0.5 rounded text-[10px] bg-neutral-900 text-neutral-400 font-medium border border-neutral-800";
      }
    }
    if (pfSub) {
      pfSub.textContent = isDay ? "Σ green days / |Σ red days|" : "Σ trade gains / |Σ trade losses|";
    }

    // Avg PnL
    const avgTitle = document.getElementById("metric-avg-pnl-title");
    const avgEl = document.getElementById("metric-avg-pnl");
    const avgSub = document.getElementById("metric-avg-pnl-subtitle");
    if (avgTitle) {
      avgTitle.textContent = isDay ? "AVG PNL / DAY" : "AVG PNL / TRADE";
    }
    if (avgEl) {
      if (metrics.avgPnl === null) {
        avgEl.textContent = "—";
        avgEl.className = "text-xl xl:text-2xl font-bold tracking-tight text-white font-mono tabular-nums";
      } else {
        const val = toDisplayVal(metrics.avgPnl);
        const prefix = getCurrencyPrefix();
        const d = getCurrencyDecimals();
        const valStr = `${val >= 0 ? "+" : "-"}${prefix}${fmtNum(Math.abs(val), d)}`;
        avgEl.textContent = valStr;
        avgEl.className = `text-xl xl:text-2xl font-bold tracking-tight font-mono tabular-nums ${metrics.avgPnl >= 0 ? "text-emerald-400" : "text-rose-400"}`;
      }
    }
    if (avgSub) {
      if (totalCount > 0) {
        avgSub.textContent = isDay
          ? `Across ${totalCount} trading ${totalCount === 1 ? "day" : "days"}`
          : `Across ${totalCount} ${totalCount === 1 ? "trade" : "trades"}`;
      } else {
        avgSub.textContent = "Across filtered range";
      }
    }

    // Streaks
    const winStrkEl = document.getElementById("metric-win-streak");
    const winStrkUnit = document.getElementById("metric-win-streak-unit");
    const winStrkSub = document.getElementById("metric-win-streak-subtitle");
    if (winStrkEl) {
      winStrkEl.textContent = metrics.longestWin !== null ? metrics.longestWin : "—";
    }
    if (winStrkUnit) {
      winStrkUnit.textContent = isDay ? "days" : "trades";
    }
    if (winStrkSub) {
      winStrkSub.textContent = isDay ? "Consecutive green days" : "Consecutive winning trades";
    }

    const lossStrkEl = document.getElementById("metric-loss-streak");
    const lossStrkUnit = document.getElementById("metric-loss-streak-unit");
    const lossStrkSub = document.getElementById("metric-loss-streak-subtitle");
    if (lossStrkEl) {
      lossStrkEl.textContent = metrics.longestLoss !== null ? metrics.longestLoss : "—";
    }
    if (lossStrkUnit) {
      lossStrkUnit.textContent = isDay ? "days" : "trades";
    }
    if (lossStrkSub) {
      lossStrkSub.textContent = isDay ? "Consecutive red days" : "Consecutive losing trades";
    }

    // Max Drawdown (MDD)
    const mddEl = document.getElementById("metric-mdd");
    const mddSub = document.getElementById("metric-mdd-subtitle");
    if (mddEl) {
      if (metrics.mdd && metrics.mdd.val !== null) {
        const val = toDisplayVal(metrics.mdd.val);
        const prefix = getCurrencyPrefix();
        const d = getCurrencyDecimals();
        if (metrics.mdd.val > 0) {
          mddEl.textContent = `-${prefix}${fmtNum(val, d)}`;
          mddEl.className = "text-xl xl:text-2xl font-bold tracking-tight text-rose-400 font-mono tabular-nums";
        } else {
          mddEl.textContent = `${prefix}${d === 2 ? "0.00" : "0.0000"}`;
          mddEl.className = "text-xl xl:text-2xl font-bold tracking-tight text-neutral-400 font-mono tabular-nums";
        }
      } else {
        mddEl.textContent = "—";
        mddEl.className = "text-xl xl:text-2xl font-bold tracking-tight text-white font-mono tabular-nums";
      }
    }
    if (mddSub) {
      if (metrics.mdd && metrics.mdd.val !== null) {
        if (metrics.mdd.val > 0) {
          mddSub.textContent = isDay ? "Daily-close peak-to-trough" : "Trade-level peak-to-trough";
        } else {
          mddSub.textContent = isDay ? "Zero drawdown across days" : "Zero drawdown across trades";
        }
      } else {
        mddSub.textContent = "Max drop from peak equity";
      }
    }

    // Total Fees Paid & Fee Drag %
    const feeEl = document.getElementById("metric-total-fees");
    const feeBadge = document.getElementById("metric-fee-drag-badge");
    const feeSub = document.getElementById("metric-fee-subtitle");
    const prefix = getCurrencyPrefix();
    const d = getCurrencyDecimals();
    if (feeEl) {
      if (metrics.fees && metrics.fees.totalFees !== null) {
        const val = toDisplayVal(metrics.fees.totalFees);
        feeEl.textContent = `${prefix}${fmtNum(val, d)}`;
      } else {
        feeEl.textContent = "—";
      }
    }
    if (feeBadge) {
      if (metrics.fees && metrics.fees.feeDrag !== null) {
        feeBadge.textContent = `FEE DRAG: ${metrics.fees.feeDrag.toFixed(1)}%`;
        feeBadge.className = "px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-400 font-mono font-medium border border-amber-500/20";
      } else {
        feeBadge.textContent = "FEE DRAG: —";
        feeBadge.className = "px-1.5 py-0.5 rounded text-[10px] bg-neutral-900 text-neutral-400 font-mono font-medium border border-neutral-800";
      }
    }
    if (feeSub) {
      const rawAvgFee = metrics.fees ? (isDay ? metrics.fees.avgPerDay : metrics.fees.avgPerTrade) : null;
      const unitSuffix = isDay ? "day" : "trade";
      if (rawAvgFee !== null && rawAvgFee !== undefined) {
        const avgStr = `${prefix}${fmtNum(toDisplayVal(rawAvgFee), d)}/${unitSuffix}`;
        feeSub.textContent =
          metrics.fees.feeDrag !== null
            ? `${metrics.fees.feeDrag.toFixed(1)}% drag · Avg ${avgStr}`
            : `Avg ${avgStr}`;
      } else {
        feeSub.textContent = "Total commission paid to broker";
      }
    }

    // Average Trade Duration (Holding Time)
    const durEl = document.getElementById("metric-avg-duration");
    const durSub = document.getElementById("metric-duration-subtitle");
    if (durEl) {
      durEl.textContent = metrics.duration && metrics.duration.avg !== null ? fmtDuration(metrics.duration.avg) : "—";
    }
    if (durSub) {
      const winLabel = isDay ? "Win Days" : "Win";
      const lossLabel = isDay ? "Loss Days" : "Loss";
      if (metrics.duration && (metrics.duration.winAvg !== null || metrics.duration.lossAvg !== null)) {
        durSub.innerHTML = `
          <span class="text-emerald-400">${winLabel}: ${fmtDuration(metrics.duration.winAvg)}</span>
          <span class="text-neutral-600">|</span>
          <span class="text-rose-400">${lossLabel}: ${fmtDuration(metrics.duration.lossAvg)}</span>
        `;
      } else {
        durSub.textContent = `${winLabel}: — | ${lossLabel}: —`;
      }
    }
  }

  function renderChart(seriesOrPositions) {
    const canvas = document.getElementById("pnl-chart");
    const badge = document.getElementById("chart-total-pnl");
    if (!canvas || typeof Chart === "undefined") return;

    let daily = seriesOrPositions;
    if (!daily || !Array.isArray(daily) || (daily.length > 0 && !("cumPnl" in daily[0]))) {
      daily = computeDailySeries(state.allPositions);
    }

    const prefix = getCurrencyPrefix();
    const unit = getCurrencyUnit();
    const d = getCurrencyDecimals();

    const finalRaw = daily.length > 0 ? daily[daily.length - 1].cumPnl : 0;
    const finalPnl = toDisplayVal(finalRaw);
    const isPositive = finalPnl >= 0;

    // Update Header Badge
    if (badge) {
      const pnlFormatted = `${finalPnl >= 0 ? "+" : "-"}${prefix}${fmtNum(Math.abs(finalPnl), d)} ${unit}`;
      badge.innerHTML = `<span>${pnlFormatted}</span>`;
      badge.className = `flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-mono text-xs font-semibold shrink-0 ${finalPnl >= 0
        ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-400"
        : "bg-rose-500/10 border border-rose-500/30 text-rose-400"
        }`;
    }

    const labels = daily.length > 0 ? daily.map((item) => item.label) : ["No Data"];
    const dataValues = daily.length > 0 ? daily.map((item) => toDisplayVal(item.cumPnl)) : [0];

    const strokeColor = isPositive ? "#00F0A8" : "#FF4D6D";

    if (state.chartInstance) {
      state.chartInstance.destroy();
      state.chartInstance = null;
    }

    const ctx = canvas.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, 360);
    if (isPositive) {
      gradient.addColorStop(0, "rgba(0, 240, 168, 0.32)");
      gradient.addColorStop(0.5, "rgba(0, 240, 168, 0.08)");
      gradient.addColorStop(1, "rgba(0, 240, 168, 0.0)");
    } else {
      gradient.addColorStop(0, "rgba(255, 77, 109, 0.32)");
      gradient.addColorStop(0.5, "rgba(255, 77, 109, 0.08)");
      gradient.addColorStop(1, "rgba(255, 77, 109, 0.0)");
    }

    state.chartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Cumulative PnL",
            data: dataValues,
            borderColor: strokeColor,
            backgroundColor: gradient,
            borderWidth: 2.5,
            fill: true,
            tension: 0.15,
            pointRadius: daily.length > 45 ? 0 : 3,
            pointHoverRadius: 6,
            pointBackgroundColor: strokeColor,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        scales: {
          x: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#737373",
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              maxTicksLimit: 12,
            },
            title: {
              display: true,
              text: "Date",
              color: "#A3A3A3",
              font: { size: 11, weight: "bold" },
            },
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#737373",
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (val) => Number(val).toLocaleString(),
            },
            title: {
              display: true,
              text: "Cumulative PnL",
              color: "#A3A3A3",
              font: { size: 11, weight: "bold" },
            },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#121212",
            titleColor: "#E5E5E5",
            bodyColor: isPositive ? "#00F0A8" : "#FF4D6D",
            borderColor: "rgba(255, 255, 255, 0.12)",
            borderWidth: 1,
            padding: 12,
            displayColors: false,
            callbacks: {
              title: function (items) {
                const idx = items[0].dataIndex;
                const item = daily[idx];
                if (!item) return "";
                return item.fullLabel;
              },
              label: function (item) {
                const idx = item.dataIndex;
                const day = daily[idx];
                if (!day) return `Cum PnL: 0 ${unit}`;
                const cumVal = toDisplayVal(day.cumPnl);
                const dayVal = toDisplayVal(day.netPnl);
                const cumStr = `${cumVal >= 0 ? "+" : "-"}${prefix}${fmtNum(Math.abs(cumVal), d)} ${unit}`;
                const dayStr = `${dayVal >= 0 ? "+" : "-"}${prefix}${fmtNum(Math.abs(dayVal), d)} ${unit}`;
                return [
                  `Cumulative PnL: ${cumStr}`,
                  `Day Net PnL: ${dayStr}`,
                  `Trades: ${day.count} (${day.wins}W / ${day.losses}L)`,
                ];
              },
            },
          },
        },
      },
    });
  }

  function renderTradeBarChart(seriesOrPositions) {
    const canvas = document.getElementById("trade-pnl-chart");
    const summaryBadge = document.getElementById("chart-trade-pnl-summary");
    if (!canvas || typeof Chart === "undefined") return;

    let daily = seriesOrPositions;
    if (!daily || !Array.isArray(daily) || (daily.length > 0 && !("cumPnl" in daily[0]))) {
      daily = computeDailySeries(state.allPositions);
    }

    const prefix = getCurrencyPrefix();
    const unit = getCurrencyUnit();
    const d = getCurrencyDecimals();

    let winDays = 0;
    let lossDays = 0;
    let totalTrades = 0;
    daily.forEach((day) => {
      if (day.netPnl > 0) winDays++;
      else if (day.netPnl < 0) lossDays++;
      totalTrades += day.count || 0;
    });

    if (summaryBadge) {
      if (daily.length > 0) {
        summaryBadge.innerHTML = `
          <span>${daily.length} Days</span>
          <span class="text-neutral-500 font-sans font-normal">|</span>
          <span class="text-emerald-400 font-bold">${winDays}W</span>
          <span class="text-neutral-500 font-sans font-normal">/</span>
          <span class="text-rose-400 font-bold">${lossDays}L</span>
          <span class="text-neutral-500 font-sans font-normal">|</span>
          <span class="text-neutral-400 font-mono text-[11px]">${totalTrades} Trades</span>
        `;
        summaryBadge.className = "flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-300 font-mono text-xs font-semibold shrink-0";
      } else {
        summaryBadge.innerHTML = `<span>0 Days</span>`;
        summaryBadge.className = "flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-400 font-mono text-xs font-semibold shrink-0";
      }
    }

    if (state.tradeChartInstance) {
      state.tradeChartInstance.destroy();
      state.tradeChartInstance = null;
    }

    const labels = daily.length > 0 ? daily.map((item) => item.label) : ["No Data"];
    const dataValues = daily.length > 0 ? daily.map((item) => toDisplayVal(item.netPnl)) : [0];
    const bgColors = dataValues.map((val) =>
      val >= 0 ? "rgba(0, 240, 168, 0.85)" : "rgba(255, 77, 109, 0.85)"
    );
    const borderColors = dataValues.map((val) => (val >= 0 ? "#00F0A8" : "#FF4D6D"));

    const ctx = canvas.getContext("2d");
    state.tradeChartInstance = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Daily Net PnL",
            data: dataValues,
            backgroundColor: bgColors,
            borderColor: borderColors,
            borderWidth: daily.length > 50 ? 0 : 1,
            borderRadius: 4,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        scales: {
          x: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#737373",
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              maxTicksLimit: 12,
            },
            title: {
              display: true,
              text: "Date",
              color: "#A3A3A3",
              font: { size: 11, weight: "bold" },
            },
          },
          y: {
            grid: { color: "rgba(255, 255, 255, 0.05)" },
            ticks: {
              color: "#737373",
              font: { family: 'JetBrains Mono, monospace', size: 11 },
              callback: (val) => Number(val).toLocaleString(),
            },
            title: {
              display: true,
              text: "Net PnL",
              color: "#A3A3A3",
              font: { size: 11, weight: "bold" },
            },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#121212",
            titleColor: "#E5E5E5",
            bodyColor: "#A3A3A3",
            borderColor: "rgba(255, 255, 255, 0.12)",
            borderWidth: 1,
            padding: 12,
            displayColors: false,
            callbacks: {
              title: function (items) {
                const idx = items[0].dataIndex;
                const day = daily[idx];
                if (!day) return "";
                return day.fullLabel;
              },
              label: function (item) {
                const idx = item.dataIndex;
                const day = daily[idx];
                if (!day) return "";
                const netVal = toDisplayVal(day.netPnl);
                const grossVal = toDisplayVal(day.grossPnl);
                const feeVal = toDisplayVal(day.fees);
                const cumVal = toDisplayVal(day.cumPnl);
                const netSign = netVal >= 0 ? "+" : "-";
                const grossSign = grossVal >= 0 ? "+" : "-";
                const cumSign = cumVal >= 0 ? "+" : "-";
                return [
                  `Daily Net PnL: ${netSign}${prefix}${fmtNum(Math.abs(netVal), d)} ${unit}`,
                  `Daily Gross PnL: ${grossSign}${prefix}${fmtNum(Math.abs(grossVal), d)} ${unit}`,
                  `Daily Fees: ${prefix}${fmtNum(feeVal, d)} ${unit}`,
                  `Trades: ${day.count} (${day.wins}W / ${day.losses}L)`,
                  `Cumulative PnL: ${cumSign}${prefix}${fmtNum(Math.abs(cumVal), d)} ${unit}`,
                ];
              },
            },
          },
        },
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Calendar Grid Renderer (PRD §11.5 & §13.6)
  // ---------------------------------------------------------------------------

  function renderCalendar(calendarMap) {
    const tbody = document.getElementById("calendar-body");
    const labelEl = document.getElementById("cal-month-label");
    const totalEl = document.getElementById("cal-month-total");
    if (!tbody || !labelEl) return;

    const year = state.calendarYear;
    const month = state.calendarMonth; // 1-indexed

    // Format Month Label
    const monthDate = new Date(Date.UTC(year, month - 1, 1));
    const monthName = monthDate.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    labelEl.textContent = `${monthName} ${year}`;

    // Month Boundaries
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstDayDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun, 6=Sat
    const daysInPrevMonth = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();

    let currentDay = 1;
    let nextMonthDay = 1;
    let monthTotal = 0;
    let monthHasTrades = false;

    const rows = [];
    let done = false;
    let weekNumber = 1;

    while (!done) {
      let weekHtml = "";
      let weekTotal = 0;
      let weekTradesCount = 0;
      let weekHasTrades = false;

      for (let dow = 0; dow < 7; dow++) {
        // 1. Trailing days of previous month
        if (rows.length === 0 && dow < firstDayDow) {
          const prevD = daysInPrevMonth - firstDayDow + dow + 1;
          weekHtml += `
            <div class="cal-cell cal-cell-adjacent">
              <span class="text-xs font-mono text-neutral-600">${prevD}</span>
              <div></div>
            </div>
          `;
        }
        // 2. Days of current month
        else if (currentDay <= daysInMonth) {
          const dayStr = `${year}-${String(month).padStart(2, "0")}-${String(currentDay).padStart(2, "0")}`;
          const isWithinFilter = dayStr >= state.from && dayStr <= state.to;
          const dayData = isWithinFilter && calendarMap ? calendarMap[dayStr] : null;

          if (dayData && dayData.count > 0) {
            const rawVal = Number(dayData.netPnl.toFixed(4));
            const val = toDisplayVal(rawVal);
            const isPos = val >= 0;
            const sign = isPos ? "+" : "-";
            const cellClass = isPos ? "cal-cell cal-cell-pos" : "cal-cell cal-cell-neg";
            const textClass = isPos ? "text-emerald-400" : "text-rose-400";
            const dotClass = isPos ? "bg-emerald-400" : "bg-rose-500";
            const prefix = getCurrencyPrefix();
            const calDecimals = state.currency === "INR" ? 0 : 2;

            weekHtml += `
              <div class="${cellClass}">
                <div class="flex justify-between items-center">
                  <span class="text-xs font-mono text-white font-semibold">${currentDay}</span>
                  <span class="w-2 h-2 rounded-full ${dotClass}"></span>
                </div>
                <div class="flex justify-between items-baseline">
                  <span class="text-xs text-neutral-500 font-mono font-medium">${dayData.count}T</span>
                  <span class="font-mono text-xs font-bold ${textClass}">${sign}${prefix}${fmtNum(Math.abs(val), calDecimals)}</span>
                </div>
              </div>
            `;
            weekTotal += val;
            weekTradesCount += dayData.count;
            weekHasTrades = true;
            monthTotal += val;
            monthHasTrades = true;
          } else {
            weekHtml += `
              <div class="cal-cell cal-cell-empty">
                <span class="text-xs font-mono text-neutral-500">${currentDay}</span>
                <div></div>
              </div>
            `;
          }
          currentDay++;
        }
        // 3. Leading days of next month
        else {
          weekHtml += `
            <div class="cal-cell cal-cell-adjacent">
              <span class="text-xs font-mono text-neutral-600">${nextMonthDay}</span>
              <div></div>
            </div>
          `;
          nextMonthDay++;
        }
      }

      // Week Total Column (Column 8, PRD §11.5)
      let weekTotalContent = "";
      const prefix = getCurrencyPrefix();
      const calDecimals = state.currency === "INR" ? 0 : 2;
      if (weekHasTrades) {
        const wVal = weekTotal;
        const wCls = wVal >= 0 ? "text-emerald-400" : "text-rose-400";
        const wSign = wVal >= 0 ? "+" : "-";
        weekTotalContent = `
          <div class="flex justify-between items-baseline w-full">
            <span class="text-xs text-neutral-500 font-mono font-medium">${weekTradesCount}T</span>
            <span class="font-mono text-xs font-bold ${wCls}">${wSign}${prefix}${fmtNum(Math.abs(wVal), calDecimals)}</span>
          </div>
        `;
      } else {
        weekTotalContent = `
          <div class="flex justify-between items-baseline w-full">
            <span class="text-xs text-neutral-600 font-mono">0T</span>
            <span class="text-xs font-mono text-neutral-500">${prefix}0.00</span>
          </div>
        `;
      }

      weekHtml += `
        <div class="cal-cell cal-cell-total flex flex-col justify-between">
          <div class="flex justify-between items-center">
            <span class="text-[10px] text-neutral-400 uppercase font-mono tracking-wider font-semibold">W${weekNumber}</span>
          </div>
          ${weekTotalContent}
        </div>
      `;

      rows.push(`<div class="grid grid-cols-8 gap-2 mb-2">${weekHtml}</div>`);
      weekNumber++;

      if (currentDay > daysInMonth) {
        done = true;
      }
    }

    tbody.innerHTML = `<tr><td colspan="8">${rows.join("")}</td></tr>`;

    // Update Month Total Summary
    if (totalEl) {
      const prefix = getCurrencyPrefix();
      if (monthHasTrades) {
        const mSign = monthTotal >= 0 ? "+" : "-";
        const mCls = monthTotal >= 0 ? "text-emerald-400" : "text-rose-400";
        totalEl.innerHTML = `
          <span class="text-neutral-400 font-sans font-medium">Month Total:</span>
          <span class="font-bold text-sm font-mono ${mCls}">${mSign}${prefix}${fmtNum(Math.abs(monthTotal), 2)}</span>
        `;
      } else {
        totalEl.innerHTML = `
          <span class="text-neutral-400 font-sans font-medium">Month Total:</span>
          <span class="text-neutral-500 font-mono font-bold text-sm">${prefix}0.00</span>
        `;
      }
    }
  }

  function setupCalendarNav() {
    const prevBtn = document.getElementById("cal-prev-btn");
    const nextBtn = document.getElementById("cal-next-btn");

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        state.calendarMonth--;
        if (state.calendarMonth < 1) {
          state.calendarMonth = 12;
          state.calendarYear--;
        }
        if (state.derived) {
          renderCalendar(state.derived.calendar);
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        state.calendarMonth++;
        if (state.calendarMonth > 12) {
          state.calendarMonth = 1;
          state.calendarYear++;
        }
        if (state.derived) {
          renderCalendar(state.derived.calendar);
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Table Renderer (PRD §11.6 - Order ID and Leverage Removed)
  // ---------------------------------------------------------------------------

  function renderTable(positions) {
    const tbody = document.getElementById("positions-body");
    const tableCountBadge = document.getElementById("table-count-badge");
    const showingCount = document.getElementById("table-showing-count");
    if (!tbody) return;

    let filtered = positions || [];

    // Filter by Symbol
    if (state.symbolFilter) {
      const q = state.symbolFilter.trim().toLowerCase();
      filtered = filtered.filter((p) => (p.symbol || "").toLowerCase().includes(q));
    }

    // Filter by Side (Direction)
    if (state.sideFilter && state.sideFilter !== "ALL") {
      filtered = filtered.filter((p) => (p.direction || "").toUpperCase() === state.sideFilter);
    }

    if (tableCountBadge) {
      tableCountBadge.textContent = `${filtered.length} Execution${filtered.length === 1 ? "" : "s"}`;
    }
    if (showingCount) {
      showingCount.textContent = filtered.length;
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty-cell text-center py-8 text-neutral-400">No trades in this range.</td></tr>`;
      return;
    }

    const rows = filtered.map((p) => {
      const isLong = (p.direction || "").toUpperCase() === "LONG";
      const badgeClass = isLong ? "badge-long" : "badge-short";
      const directionBadge = `<span class="${badgeClass}">${p.direction || "—"}</span>`;

      const netClass = p.net_pnl > 0 ? "text-emerald-400" : p.net_pnl < 0 ? "text-rose-400" : "text-neutral-400";
      const netSign = p.net_pnl > 0 ? "+" : p.net_pnl < 0 ? "-" : "";

      const flaggedClass = p.note ? "flagged" : "";
      const noteHtml = p.note ? `<span class="note-cell">${p.note}</span>` : '<span class="text-neutral-600">—</span>';

      const prefix = getCurrencyPrefix();
      const d = getCurrencyDecimals();
      const dispFee = toDisplayVal(p.fees);
      const dispNet = toDisplayVal(p.net_pnl);
      const dispGross = toDisplayVal(p.gross_pnl);

      return `
        <tr class="trade-row hover:bg-neutral-900/60 transition-colors group ${flaggedClass}" data-pos-id="${p.position_id}">
          <td class="py-3 px-4 font-sans font-semibold text-white col-symbol">
            <div class="flex items-center gap-1.5">
              <span>${p.symbol}</span>
              <span class="accordion-toggle" title="Toggle details">▾</span>
            </div>
          </td>
          <td class="py-3 px-4 col-direction">${directionBadge}</td>
          <td class="py-3 px-4 text-right font-medium col-quantity">${fmtNum(p.quantity, 6)}</td>
          <td class="py-3 px-4 text-neutral-400 col-desktop col-opentime">${fmtIst(p.open_time)}</td>
          <td class="py-3 px-4 text-neutral-400 col-closetime">${fmtIst(p.close_time)}</td>
          <td class="py-3 px-4 text-right text-neutral-300 col-desktop col-entryprice">${p.entry_price !== null ? fmtNum(p.entry_price, 8) : "—"}</td>
          <td class="py-3 px-4 text-right text-neutral-300 col-desktop col-exitprice">${fmtNum(p.exit_price, 8)}</td>
          <td class="py-3 px-4 text-right text-neutral-400 col-desktop col-fee">${prefix}${fmtNum(dispFee, d)}</td>
          <td class="py-3 px-4 text-right font-bold ${netClass} col-netpnl">${netSign}${prefix}${fmtNum(Math.abs(dispNet), d)}</td>
          <td class="py-3 px-4 col-desktop col-note">${noteHtml}</td>
        </tr>
        <tr class="trade-detail-row hidden ${flaggedClass}" id="detail-${p.position_id}">
          <td colspan="10">
            <div class="trade-detail-content">
              <div class="detail-grid">
                <div class="detail-field">
                  <span class="detail-label">Instrument</span>
                  <span class="detail-val font-semibold text-white">${p.symbol}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Side</span>
                  <span class="detail-val">${directionBadge}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Quantity</span>
                  <span class="detail-val font-mono">${fmtNum(p.quantity, 6)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Entry Price</span>
                  <span class="detail-val font-mono">${p.entry_price !== null ? fmtNum(p.entry_price, 8) : "—"}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Exit Price</span>
                  <span class="detail-val font-mono">${fmtNum(p.exit_price, 8)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Fee</span>
                  <span class="detail-val font-mono">${prefix}${fmtNum(dispFee, d)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Gross PnL</span>
                  <span class="detail-val font-mono">${prefix}${fmtNum(dispGross, d)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Net PnL</span>
                  <span class="detail-val font-mono font-bold ${netClass}">${netSign}${prefix}${fmtNum(Math.abs(dispNet), d)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Entry Time (IST)</span>
                  <span class="detail-val font-mono">${fmtIst(p.open_time)}</span>
                </div>
                <div class="detail-field">
                  <span class="detail-label">Exit Time (IST)</span>
                  <span class="detail-val font-mono">${fmtIst(p.close_time)}</span>
                </div>
                ${p.note ? `
                <div class="detail-field detail-field-full">
                  <span class="detail-label">Note / Flag</span>
                  <span class="detail-val note-cell">${p.note}</span>
                </div>` : ""}
              </div>
            </div>
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = rows.join("");
  }

  function setupTableAccordion() {
    const tbody = document.getElementById("positions-body");
    if (!tbody) return;

    tbody.addEventListener("click", (e) => {
      // Accordion expansion is active on screens < 1024px (PRD §11.6)
      if (window.innerWidth >= 1024) return;

      const row = e.target.closest(".trade-row");
      if (!row) return;

      const posId = row.getAttribute("data-pos-id");
      if (!posId) return;

      const detailRow = document.getElementById(`detail-${posId}`);
      if (!detailRow) return;

      const isExpanded = !detailRow.classList.contains("hidden");
      if (isExpanded) {
        detailRow.classList.add("hidden");
        row.classList.remove("expanded");
      } else {
        detailRow.classList.remove("hidden");
        row.classList.add("expanded");
      }
    });
  }

  function setupTableControls() {
    const searchInput = document.getElementById("symbol-search-input");
    const btnAll = document.getElementById("filter-side-all");
    const btnLong = document.getElementById("filter-side-long");
    const btnShort = document.getElementById("filter-side-short");
    const exportBtn = document.getElementById("export-csv-btn");

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.symbolFilter = e.target.value;
        renderTable(state.allPositions);
      });
    }

    function updateSideFilter(side) {
      state.sideFilter = side;
      const btns = [
        { el: btnAll, side: "ALL" },
        { el: btnLong, side: "LONG" },
        { el: btnShort, side: "SHORT" },
      ];
      btns.forEach(({ el, side: s }) => {
        if (!el) return;
        if (s === side) {
          el.className = "px-2.5 py-1 bg-neutral-800 text-white rounded shadow-sm transition";
        } else {
          el.className = `px-2.5 py-1 ${s === "LONG" ? "hover:text-emerald-400" : s === "SHORT" ? "hover:text-rose-400" : "hover:text-white"} text-neutral-400 transition-colors`;
        }
      });
      renderTable(state.allPositions);
    }

    if (btnAll) btnAll.addEventListener("click", () => updateSideFilter("ALL"));
    if (btnLong) btnLong.addEventListener("click", () => updateSideFilter("LONG"));
    if (btnShort) btnShort.addEventListener("click", () => updateSideFilter("SHORT"));

    if (exportBtn) {
      exportBtn.addEventListener("click", exportTradesToCsv);
    }
  }

  function exportTradesToCsv() {
    const positions = state.allPositions || [];
    if (positions.length === 0) {
      showToast("No trades to export.");
      return;
    }

    const headers = [
      "Position ID",
      "Symbol",
      "Direction",
      "Quantity",
      "Entry Time (IST)",
      "Exit Time (IST)",
      "Entry Price",
      "Exit Price",
      "Fee",
      "Gross PnL",
      "Net PnL",
      "Note",
    ];

    const rows = positions.map((p) => [
      `"${p.position_id}"`,
      `"${p.symbol}"`,
      `"${p.direction}"`,
      p.quantity,
      `"${fmtIst(p.open_time)}"`,
      `"${fmtIst(p.close_time)}"`,
      p.entry_price !== null ? p.entry_price : "",
      p.exit_price,
      p.fees,
      p.gross_pnl,
      p.net_pnl,
      `"${p.note || ""}"`,
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `trades_${state.from}_to_${state.to}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function showToast(message, duration = 3000) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove("hidden");
    toast.style.opacity = "1";
    setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => toast.classList.add("hidden"), 300);
    }, duration);
  }

  function setBanner(type, htmlContent, autoDismissMs = 0) {
    const banner = document.getElementById("sync-banner");
    if (!banner) return;

    if (!type) {
      banner.className = "banner hidden";
      banner.innerHTML = "";
      return;
    }

    banner.className = `banner banner-${type}`;
    banner.innerHTML = htmlContent;
    banner.classList.remove("hidden");
    banner.style.opacity = "1";

    if (autoDismissMs > 0) {
      setTimeout(() => {
        banner.style.opacity = "0";
        setTimeout(() => banner.classList.add("hidden"), 300);
      }, autoDismissMs);
    }
  }

  function updateSyncIndicator(lastSyncedAt) {
    const dot = document.getElementById("sync-dot");
    const ping = document.getElementById("sync-ping");
    const text = document.getElementById("sync-time-text");
    if (!dot || !text) return;

    if (!lastSyncedAt) {
      dot.className = "relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500";
      if (ping) ping.className = "hidden";
      text.textContent = "Never";
      text.className = "font-mono text-rose-400 font-semibold";
      return;
    }

    const ageMs = Date.now() - Number(lastSyncedAt);
    const dayMs = 24 * 3600 * 1000;

    if (ageMs < dayMs) {
      dot.className = "relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500";
      if (ping) ping.className = "animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75";
      text.className = "font-mono text-emerald-400 font-semibold";
    } else if (ageMs <= 7 * dayMs) {
      dot.className = "relative inline-flex rounded-full h-2.5 w-2.5 bg-yellow-500";
      if (ping) ping.className = "animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75";
      text.className = "font-mono text-yellow-400 font-semibold";
    } else {
      dot.className = "relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500";
      if (ping) ping.className = "hidden";
      text.className = "font-mono text-rose-400 font-semibold";
    }

    text.textContent = fmtIstShort(lastSyncedAt);
  }

  // ---------------------------------------------------------------------------
  // Data Fetching & State Pipeline
  // ---------------------------------------------------------------------------

  async function fetchMeta() {
    try {
      const res = await fetch("/api/meta");
      if (res.ok) {
        state.meta = await res.json();
        updateSyncIndicator(state.meta.last_synced_at);
        return state.meta;
      }
    } catch (e) {
      console.warn("Failed to fetch meta:", e);
    }
    return null;
  }

  async function fetchBalance() {
    try {
      const res = await fetch("/api/balance");
      if (res.ok) {
        state.balance = await res.json();
        renderBalance(state.balance);
        return state.balance;
      }
    } catch (e) {
      console.warn("Failed to fetch balance:", e);
    }
    return null;
  }

  async function fetchPositions() {
    const tbody = document.getElementById("positions-body");
    const countBadge = document.getElementById("trade-count-badge");

    try {
      const res = await fetch(`/api/positions?from=${encodeURIComponent(state.from)}&to=${encodeURIComponent(state.to)}`);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errData.error || "Failed to fetch positions");
      }

      state.allPositions = await res.json();

      // Compute derived metrics, chart points, & calendar map
      state.derived = computeAll(state.allPositions);

      // Render all widgets (SYSTEM_DESIGN.md Section 9)
      renderMetrics(state.derived.metrics, state.allPositions);
      renderChart(state.derived.dailySeries);
      renderTradeBarChart(state.derived.dailySeries);
      renderCalendar(state.derived.calendar);
      renderTable(state.allPositions);

      if (countBadge) {
        countBadge.textContent = `${state.allPositions.length} Trade${state.allPositions.length === 1 ? "" : "s"}`;
      }
    } catch (err) {
      console.error("Error fetching positions:", err);
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="10" class="empty-cell text-center py-8 text-rose-400">Error: ${err.message}</td></tr>`;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Sync Orchestration & Polling (PRD §11.7 & §11.8)
  // ---------------------------------------------------------------------------

  async function triggerSync(isAutoFirstSync = false) {
    const resyncBtn = document.getElementById("resync-btn");
    const spinner = document.getElementById("btn-spinner");
    const icon = document.getElementById("btn-icon");
    const label = document.getElementById("btn-label");

    if (state.isSyncing) {
      showToast("Sync already in progress.");
      return;
    }

    try {
      resyncBtn.disabled = true;
      if (icon) icon.classList.add("hidden");
      if (spinner) spinner.classList.remove("hidden");
      if (label) label.textContent = "Syncing...";

      const res = await fetch("/api/sync", { method: "POST" });

      if (res.status === 409) {
        showToast("Sync already in progress.");
        startPollingSyncStatus();
        return;
      }

      if (!res.ok) {
        throw new Error(`Sync trigger failed with status ${res.status}`);
      }

      state.isSyncing = true;
      if (isAutoFirstSync) {
        setBanner("active", `<div style="display:flex;align-items:center;gap:10px;"><span class="spinner"></span><span>First sync — this takes ~20 s</span></div>`);
      } else {
        setBanner("active", `<div style="display:flex;align-items:center;gap:10px;"><span class="spinner"></span><span>Syncing from BingX...</span></div>`);
      }

      startPollingSyncStatus();
    } catch (e) {
      console.error("Failed to trigger sync:", e);
      setBanner("error", `<span>Failed to trigger sync: ${e.message}</span>`);
      resyncBtn.disabled = false;
      if (spinner) spinner.classList.add("hidden");
      if (icon) icon.classList.remove("hidden");
      if (label) label.textContent = "Resync";
      state.isSyncing = false;
    }
  }

  function startPollingSyncStatus() {
    if (state.syncPolling) clearInterval(state.syncPolling);

    state.syncPolling = setInterval(async () => {
      try {
        const res = await fetch("/api/sync/status");
        if (!res.ok) return;

        const data = await res.json();

        if (data.running) {
          state.isSyncing = true;
          const total = data.window_total || 13;
          const current = data.window_index || 1;
          setBanner(
            "active",
            `<div style="display:flex;align-items:center;gap:10px;">
              <span class="spinner"></span>
              <span>Syncing… window ${current} of ${total}</span>
            </div>`
          );
        } else {
          // Sync completed
          clearInterval(state.syncPolling);
          state.syncPolling = null;
          state.isSyncing = false;

          const resyncBtn = document.getElementById("resync-btn");
          const spinner = document.getElementById("btn-spinner");
          const icon = document.getElementById("btn-icon");
          const label = document.getElementById("btn-label");
          if (resyncBtn) resyncBtn.disabled = false;
          if (spinner) spinner.classList.add("hidden");
          if (icon) icon.classList.remove("hidden");
          if (label) label.textContent = "Resync";

          handleSyncCompleted(data.last_result);

          // Refresh metadata, balance, and positions
          await fetchMeta();
          await fetchBalance();
          await fetchPositions();
        }
      } catch (err) {
        console.warn("Error polling sync status:", err);
      }
    }, 500);
  }

  function handleSyncCompleted(result) {
    if (!result) {
      setBanner(null);
      return;
    }

    const errors = result.errors || [];
    const inserted = result.inserted_orders || 0;
    const newPos = result.new_positions || 0;

    if (result.fatal) {
      setBanner(
        "error",
        `<span>Sync failed: ${result.fatal}. Showing last known data.</span>
         <button class="px-2 py-1 bg-blue-600 hover:bg-blue-500 rounded text-xs text-white font-semibold ml-3" onclick="window.triggerManualSync()">Retry</button>`
      );
    } else if (errors.length > 0) {
      setBanner(
        "warning",
        `<span>Sync completed with errors — ${errors.length} window(s) failed. Some trades may be missing.</span>
         <button class="ml-auto text-amber-300 font-bold px-2" onclick="document.getElementById('sync-banner').classList.add('hidden')">×</button>`
      );
    } else {
      let msg = "";
      if (inserted === 0 && newPos === 0) {
        msg = "Already up to date.";
      } else {
        msg = `Synced — ${inserted} new order${inserted === 1 ? "" : "s"}, ${newPos} new position${newPos === 1 ? "" : "s"}.`;
      }
      setBanner("success", `<span>${msg}</span>`, 2000);
    }
  }

  // ---------------------------------------------------------------------------
  // Date Filter Bar Setup (PRD §11.2)
  // ---------------------------------------------------------------------------

  function setupFilterBar() {
    const fromInput = document.getElementById("filter-from");
    const toInput = document.getElementById("filter-to");
    const errorEl = document.getElementById("filter-error");

    const today = getIstToday();

    fromInput.min = CUTOFF_DATE;
    fromInput.max = today;
    toInput.min = CUTOFF_DATE;
    toInput.max = today;

    fromInput.value = state.from;
    toInput.value = state.to;

    function handleDateChange() {
      const fromVal = fromInput.value;
      const toVal = toInput.value;

      if (!fromVal || !toVal) return;

      if (fromVal > toVal) {
        errorEl.textContent = "From must be on or before To";
        errorEl.classList.remove("hidden");
        return;
      }

      errorEl.classList.add("hidden");
      state.from = fromVal;
      state.to = toVal;
      fetchPositions();
    }

    fromInput.addEventListener("change", handleDateChange);
    toInput.addEventListener("change", handleDateChange);
  }

  // ---------------------------------------------------------------------------
  // App Boot Sequence (PRD §11.8)
  // ---------------------------------------------------------------------------

  async function init() {
    // Initial calendar month from state.to (or current IST date)
    const toDateParts = state.to.split("-");
    state.calendarYear = parseInt(toDateParts[0], 10);
    state.calendarMonth = parseInt(toDateParts[1], 10);

    setupBasisToggle();
    setupCurrencyToggle();
    fetchInrRate();

    setupFilterBar();
    setupCalendarNav();
    setupTableAccordion();
    setupTableControls();

    const resyncBtn = document.getElementById("resync-btn");
    if (resyncBtn) {
      resyncBtn.addEventListener("click", () => triggerSync(false));
    }

    window.triggerManualSync = () => triggerSync(false);

    // Initial parallel load: meta, balance, & positions
    const [meta] = await Promise.all([
      fetchMeta(),
      fetchBalance(),
      fetchPositions(),
    ]);

    // Auto-sync on first visit if never synced or position_count == 0
    if (!meta || meta.last_synced_at === null || meta.position_count === 0) {
      console.log("Empty DB detected: triggering initial auto-sync...");
      triggerSync(true);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
