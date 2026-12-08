"use client";

import { useEffect, useRef, useState } from "react";
import { createChart } from "lightweight-charts";

// The interactive chart for coin pages and the test page, built on
// the TradingView lightweight charts library. The range buttons
// above it are the zoom: one tap sets the window, always. Dragging
// moves along the line and the crosshair reads the exact value at
// that point; the drag stays inside the chart, so a vertical swipe
// still scrolls the page past it. No instruction text rides under
// it: the chart has to read on its own, on a phone first.
//
// Props:
//   points          [{ t, v }] oldest first; t is a unix time in
//                   seconds, v is the value at that check or trade
//   markers         [{ t, side }] real trades to dot on the line;
//                   side is "buy" or "sell". Dots are trades, the
//                   line is the price those trades made.
//   format          "views" for full view counts, "price" for SOL
//                   per one million tokens with four decimals
//   colorBy         "value" (default): a stretch wears green when
//                   the drawn value climbs, red when it falls.
//                   "speed": a stretch wears green when the value's
//                   SPEED climbs, red when its speed falls — the
//                   channel gains chart's law (founder, Dec 6,
//                   2026), because a view count itself only climbs
//                   and would paint the whole line one flat green.
//   height          chart height in pixels, default 260
//   hideTimeframes  true on the test page, which carries its own
//                   timeframe tabs above the chart

const RANGES = [
  { id: "24h", label: "24H", seconds: 86400 },
  { id: "7d", label: "7D", seconds: 7 * 86400 },
  { id: "30d", label: "30D", seconds: 30 * 86400 },
  { id: "all", label: "All", seconds: null },
];

const BUY_COLOR = "#34d399";
const SELL_COLOR = "#f0766b";

function cleanPoints(points) {
  const byTime = new Map();
  for (const p of points || []) {
    if (typeof p.t === "number" && typeof p.v === "number") {
      byTime.set(p.t, p.v); // a later point at the same second wins
    }
  }
  return [...byTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, value]) => ({ time, value }));
}

// One dot per second at most: trades inside the same second share a
// chart point, so the last trade of that second carries the dot.
function cleanMarkers(markers) {
  const byTime = new Map();
  for (const m of markers || []) {
    if (typeof m.t === "number") byTime.set(m.t, m.side);
  }
  return [...byTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, side]) => ({
      time,
      position: "inBar",
      shape: "circle",
      color: side === "sell" ? SELL_COLOR : BUY_COLOR,
    }));
}

// Axis labels a phone can read at a glance: a day reads as a short
// date, a time of day as hours and minutes, nothing longer. When
// the chart spans more than a day and a half, a time label carries
// its date too, so no label ever floats without the day it
// belongs to.
function makeTickLabel(spanSeconds) {
  const longSpan = spanSeconds > 36 * 3600;
  // Readability Wave B (Dec 4): on a young chart every point
  // can sit inside one hour, so the axis generator places
  // ticks whose formatted labels are identical — the channel
  // chart read "4 Dec, 06:20" at both ends. A label that
  // repeats the one before it is suppressed, so no label
  // ever stands twice in a row on the axis.
  let lastLabel = null;
  return (time, tickMarkType) => {
    const d = new Date(time * 1000);
    let label;
    if (tickMarkType <= 1) {
      // The full year, always (Readability Wave A, Dec 4):
      // the two digit year read as a day date — "Dec 26"
      // standing before "4 Dec" on the /test chart — and
      // the axis seemed to run out of time order.
      label = d.toLocaleDateString([], { month: "short", year: "numeric" });
    } else if (tickMarkType === 2) {
      label = d.toLocaleDateString([], { month: "short", day: "numeric" });
    } else {
      const timeText = d.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      if (!longSpan) {
        label = timeText;
      } else {
        const dateText = d.toLocaleDateString([], {
          month: "short",
          day: "numeric",
        });
        label = `${dateText}, ${timeText}`;
      }
    }
    if (label === lastLabel) return "";
    lastLabel = label;
    return label;
  };
}

export default function InteractiveChart({
  points,
  markers,
  format = "views",
  colorBy = "value",
  height = 260,
  hideTimeframes = false,
}) {
  const boxRef = useRef(null);
  const dotRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const [range, setRange] = useState("all");
  const lastPointRef = useRef(null);
  const markersRef = useRef(markers);
  markersRef.current = markers;

  const data = cleanPoints(points);
  lastPointRef.current = data.length ? data[data.length - 1] : null;

  useEffect(() => {
    if (!boxRef.current || data.length < 2) return;
    const spanSeconds = data[data.length - 1].time - data[0].time;
    const chart = createChart(boxRef.current, {
      height,
      layout: {
        background: { color: "transparent" },
        textColor: "#94a89b",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(16, 90, 70, 0.35)" },
        horzLines: { color: "rgba(16, 90, 70, 0.35)" },
      },
      rightPriceScale: {
        borderColor: "rgba(16, 90, 70, 0.5)",
        scaleMargins:
          format === "views"
            ? { top: 0.14, bottom: 0.3 }
            : { top: 0.22, bottom: 0.18 },
      },
      timeScale: {
        borderColor: "rgba(16, 90, 70, 0.5)",
        timeVisible: true,
        secondsVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        rightOffset: 3,
        tickMarkFormatter: makeTickLabel(spanSeconds),
      },
      // The crosshair's axis chips are OFF (Fix Wave 6): the
      // library draws them on top of the axis labels they
      // point at, so a chip covered the very numbers it was
      // reading. The crosshair lines still track the point;
      // its value reads off the uncovered axis, and the
      // latest value is printed in the chart's head line.
      crosshair: {
        vertLine: { color: "#34d399", labelVisible: false },
        horzLine: { color: "#34d399", labelVisible: false },
      },
      // Touch and drag contract: a horizontal drag works the chart
      // (pan along the line, crosshair reading values), a vertical
      // drag belongs to the page and scrolls it. The mouse wheel
      // scrolls the page too; the range buttons are the one zoom
      // this chart promises. Pinch scaling stays switched on inside
      // the chart as a bonus where the device supports it.
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        mouseWheel: false,
        pinch: true,
        axisPressedMouseMove: { time: false, price: false },
      },
    });
    // Honest scale for view counts (Redesign Plan v2, R10): the
    // axis range is set from the data's own span, padded by a
    // quarter of the span on each side — never from zero. An axis
    // that starts at zero pins a growing line to its top edge and
    // swallows the very change the chart exists to show (a rise
    // from 1.0M to 1.1M on a 0 to 1.2M axis reads as a flat line);
    // on the data's own range the same rise reads as a rise, at
    // its true size, and the latest point still sits clear of the
    // top edge so its value label never lands on an axis label.
    const viewsAutoscale =
      format === "views"
        ? () => {
            let min = Infinity;
            let max = -Infinity;
            for (const p of data) {
              if (p.value < min) min = p.value;
              if (p.value > max) max = p.value;
            }
            let span = max - min;
            if (!(span > 0)) span = Math.max(max * 0.01, 1);
            const pad = span * 0.25;
            return {
              priceRange: { minValue: min - pad, maxValue: max + pad },
            };
          }
        : undefined;
    // The segmented colour law (Index wave task 6, Dec 6,
    // 2026; the founder's law, crowned first for the Index
    // speed line): every stretch of the line takes its own
    // colour, green where it climbs, red where it falls,
    // and the fill and the end dot follow the final stretch.
    // One chart language across the whole site. The library
    // colours a series in one colour only, so the line is
    // drawn as one line series per same-direction run over
    // an area series that carries the fill alone; a flat
    // stretch wears the colour of the stretch before it.
    const UP_COLOR = "#34d399";
    const DOWN_COLOR = "#f0766b";
    const valueColor = (i) => {
      for (let j = i; j >= 1; j--) {
        if (data[j].value > data[j - 1].value) return UP_COLOR;
        if (data[j].value < data[j - 1].value) return DOWN_COLOR;
      }
      return UP_COLOR;
    };
    // Speed mode (channel gains, Dec 6, 2026): the stretch
    // between two checks is timed, so its speed is views per
    // second across it. A stretch is green when its speed
    // beats the stretch before it, red when it falls short;
    // an exactly matched speed wears the colour of the last
    // decided stretch, and the first stretch, which has no
    // speed before it, takes the first decided colour ahead.
    const speeds = [null];
    for (let j = 1; j < data.length; j++) {
      speeds.push(
        (data[j].value - data[j - 1].value) /
          Math.max(data[j].time - data[j - 1].time, 1)
      );
    }
    const speedColor = (i) => {
      for (let j = i; j >= 2; j--) {
        if (speeds[j] > speeds[j - 1]) return UP_COLOR;
        if (speeds[j] < speeds[j - 1]) return DOWN_COLOR;
      }
      for (let j = 2; j < speeds.length; j++) {
        if (speeds[j] > speeds[j - 1]) return UP_COLOR;
        if (speeds[j] < speeds[j - 1]) return DOWN_COLOR;
      }
      return UP_COLOR;
    };
    const stretchColor = colorBy === "speed" ? speedColor : valueColor;
    const finalColor =
      data.length >= 2 ? stretchColor(data.length - 1) : UP_COLOR;
    const priceFormat =
      format === "price"
        ? { type: "custom", formatter: (v) => v.toFixed(4) }
        : {
            type: "custom",
            formatter: (v) => new Intl.NumberFormat("en-US").format(Math.round(v)),
          };
    const series = chart.addAreaSeries({
      lineVisible: false,
      // The series' own last value chip and price line are
      // OFF too (Fix Wave 6): the chip rides the price axis
      // and covers its tick labels. The latest value stands
      // in the chart's head line instead.
      lastValueVisible: false,
      priceLineVisible: false,
      topColor:
        finalColor === UP_COLOR
          ? "rgba(52, 211, 153, 0.42)"
          : "rgba(240, 118, 107, 0.42)",
      bottomColor:
        finalColor === UP_COLOR
          ? "rgba(52, 211, 153, 0.02)"
          : "rgba(240, 118, 107, 0.02)",
      autoscaleInfoProvider: viewsAutoscale,
      priceFormat,
    });
    series.setData(data);
    // One line series per run of same-direction stretches.
    const runs = [];
    for (let i = 1; i < data.length; i++) {
      const col = stretchColor(i);
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.color === col) {
        lastRun.points.push({ ...data[i], idx: i });
      } else {
        runs.push({
          color: col,
          points: [
            { ...data[i - 1], idx: i - 1 },
            { ...data[i], idx: i },
          ],
        });
      }
    }
    const segSeries = runs.map((run) => {
      const s = chart.addLineSeries({
        color: run.color,
        lineWidth: 2,
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: viewsAutoscale,
        priceFormat,
      });
      s.setData(run.points.map(({ time, value }) => ({ time, value })));
      return { series: s, points: run.points };
    });
    if (dotRef.current) {
      dotRef.current.style.background = finalColor;
    }
    // Gain bars under the views line: how many views landed between
    // one check and the next, the volume strip of this chart. Price
    // charts get none; candles and bars belong to price, and this
    // strip is the honest shape for counts.
    let gainsSeries = null;
    let gainsData = null;
    if (format === "views" && data.length >= 3) {
      gainsSeries = chart.addHistogramSeries({
        priceScaleId: "gains",
        // The gains scale carries no last value chip
        // (Readability Wave B, Dec 4): the library drew one
        // by default, a small green box with a bare number
        // at the chart's bottom right that nothing on the
        // page named. The strip itself stays; the stray
        // chip goes.
        lastValueVisible: false,
        priceLineVisible: false,
        priceFormat: {
          type: "custom",
          formatter: (v) => new Intl.NumberFormat("en-US").format(Math.round(v)),
        },
      });
      gainsData = data.slice(1).map((p, i) => ({
        time: p.time,
        value: Math.max(p.value - data[i].value, 0),
        // In speed mode a bar wears its own stretch's colour,
        // so the strip speaks the same language as the line;
        // in value mode the standing rule stands (green when
        // views landed, grey when none did).
        color:
          p.value > data[i].value
            ? colorBy === "speed" && stretchColor(i + 1) === DOWN_COLOR
              ? "rgba(240, 118, 107, 0.5)"
              : "rgba(52, 211, 153, 0.5)"
            : "rgba(148, 168, 155, 0.25)",
      }));
      gainsSeries.setData(gainsData);
      chart.priceScale("gains").applyOptions({
        scaleMargins: { top: 0.85, bottom: 0.02 },
      });
    }
    chart.timeScale().fitContent();
    chartRef.current = chart;
    seriesRef.current = series;

    // The pulsing dot rides the head of the line: the latest real
    // point, wherever the visitor has moved the window to. It
    // hides when the head sits outside the visible window.
    const placeDot = () => {
      const dot = dotRef.current;
      const lp = lastPointRef.current;
      if (!dot || !lp) return;
      const cx = chart.timeScale().timeToCoordinate(lp.time);
      const cy = series.priceToCoordinate(lp.value);
      if (cx === null || cy === null) {
        dot.style.display = "none";
        return;
      }
      dot.style.display = "block";
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(placeDot);

    const tradeMarkers = cleanMarkers(markersRef.current);
    const hasMarkers = tradeMarkers.length > 0;

    // The line draws in from the left when the chart first appears,
    // across the same fixed window it will rest in, so nothing jumps.
    // The motion only reveals the real points; it invents none. A
    // visitor who prefers reduced motion gets the finished chart.
    // When trade dots ride the line, the full line and its dots land
    // together at once, so a dot never floats ahead of its point.
    let revealRaf = null;
    if (
      !hasMarkers &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      data.length >= 4
    ) {
      const t0 = performance.now();
      const dur = 650;
      const step = (now) => {
        const p = Math.min((now - t0) / dur, 1);
        const n = Math.max(2, Math.ceil(data.length * p));
        series.setData(data.slice(0, n));
        for (const seg of segSeries) {
          seg.series.setData(
            seg.points
              .filter((pt) => pt.idx < n)
              .map(({ time, value }) => ({ time, value }))
          );
        }
        if (gainsSeries && gainsData) {
          gainsSeries.setData(gainsData.slice(0, Math.max(n - 1, 0)));
        }
        if (p < 1) {
          revealRaf = requestAnimationFrame(step);
        } else {
          placeDot();
        }
      };
      revealRaf = requestAnimationFrame(step);
    }
    if (hasMarkers) {
      series.setMarkers(tradeMarkers);
    }
    placeDot();
    requestAnimationFrame(placeDot);

    const onResize = () => {
      if (boxRef.current) {
        chart.applyOptions({ width: boxRef.current.clientWidth });
      }
      placeDot();
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => {
      if (revealRaf) cancelAnimationFrame(revealRaf);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(placeDot);
      window.removeEventListener("resize", onResize);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
    // The chart is built once per data set; range changes move the
    // visible window instead of rebuilding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(data), format, colorBy, height]);

  // Trade dots follow the data when a poll brings fresh trades in.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    series.setMarkers(cleanMarkers(markers));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(markers || [])]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || data.length < 2) return;
    const last = data[data.length - 1].time;
    const r = RANGES.find((x) => x.id === range);
    if (!r || r.seconds === null) {
      chart.timeScale().fitContent();
    } else {
      chart.timeScale().setVisibleRange({
        from: Math.max(last - r.seconds, data[0].time),
        to: last,
      });
    }
  }, [range, data]);

  if (data.length < 2) {
    return (
      <p className="status" style={{ margin: "18px 0" }}>
        The chart is still building. The first checks have landed, and
        the line grows with every new check.
      </p>
    );
  }

  return (
    <div>
      {!hideTimeframes && (
        <div className="tabs" role="tablist" aria-label="Chart timeframe" style={{ marginBottom: 10 }}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              className={range === r.id ? "tab active" : "tab"}
              onClick={() => setRange(r.id)}
              role="tab"
              aria-selected={range === r.id}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
      <div className="ichart-wrap">
        <div ref={boxRef} className="ichart" style={{ height }} />
        <span ref={dotRef} className="chart-live-dot" aria-hidden="true" />
      </div>
    </div>
  );
}
