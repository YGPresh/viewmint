// One resolver for a channel's market state, read from the same
// published data the surfaces already carry: predict.json for the
// markets, channels.json for the baskets. Three states, and only
// what the data proves:
//
//   market — a live Predict market stands on this channel, or on
//            the very video that is moving; the tap lands on it.
//   basket — no market of its own, but the channel stands in a
//            basket that carries a live basket market or the
//            listed coin; the tap lands on the basket's page.
//   none   — neither stands; the tap lands on the channel page,
//            which says so plainly and offers the watch.
//
// A market counts as live when its on chain record stands and
// its deadline is still ahead at the moment of the check. A
// basket market belongs to the basket its name carries ("The
// Story Of basket (two watched videos)" belongs to The Story
// Of); no tie is ever guessed beyond what the record says.

export function liveMarkets(predictData, nowSeconds) {
  return (predictData.markets || []).filter(
    (m) =>
      m.onChain &&
      m.onChain.marketPda &&
      typeof m.deadlineTs === "number" &&
      m.deadlineTs > nowSeconds
  );
}

function basketBaseName(channelName) {
  return (channelName || "").replace(/\s+(basket|group)\b.*$/i, "").trim();
}

export function basketMarketFor(format, markets) {
  return (
    markets.find(
      (m) => m.kind === "basket" && basketBaseName(m.channelName) === format.name
    ) || null
  );
}

// formats: the named baskets (allFormats entries of kind
// "basket"); styleBaskets: allStyleBaskets entries. Pattern
// groups never carry a market or a coin, so they never enter
// this resolution.
export function channelMarketState(
  channel,
  predictData,
  formats,
  styleBaskets,
  nowSeconds
) {
  const markets = liveMarkets(predictData, nowSeconds);
  const cid = channel.channelId;
  const videoId = channel.topVideo ? channel.topVideo.id : null;

  // A market on the very video that is moving.
  if (videoId) {
    const onVideo = markets.find(
      (m) => m.videoId === videoId || m.videoIdA === videoId || m.videoIdB === videoId
    );
    if (onVideo) return { state: "market", market: onVideo };
  }

  // A market on the channel itself: its own video or upload
  // market, or a head to head it stands in.
  const onChannel = markets.find(
    (m) => m.channelId === cid || m.channelIdB === cid
  );
  if (onChannel) return { state: "market", market: onChannel };

  // The moving video standing inside a live basket market: the
  // market settles on that video's views as part of the basket.
  if (videoId) {
    const inBasket = markets.find(
      (m) =>
        m.kind === "basket" &&
        (m.memberVideos || []).some((v) => v.videoId === videoId)
    );
    if (inBasket) return { state: "market", market: inBasket };
  }

  // A basket the channel stands in, when that basket carries a
  // live basket market or the listed coin.
  const baskets = [...(formats || []), ...(styleBaskets || [])].filter(
    (f) => f.kind === "basket" || f.kind === "style-basket"
  );
  for (const f of baskets) {
    const member = (f.channels || []).some((mem) => mem.channel_id === cid);
    if (!member) continue;
    const basketMarket = basketMarketFor(f, markets);
    if (basketMarket || f.coin) {
      return { state: "basket", format: f, market: basketMarket, coin: f.coin || null };
    }
  }

  return { state: "none" };
}

// Where a tap on a resolved entry lands. Null means the caller
// falls back to the channel page (the "none" state).
export function marketHref(resolved) {
  if (!resolved) return null;
  if (resolved.state === "market") return `/predict#market-${resolved.market.id}`;
  if (resolved.state === "basket") return `/format/${resolved.format.slug}`;
  return null;
}
