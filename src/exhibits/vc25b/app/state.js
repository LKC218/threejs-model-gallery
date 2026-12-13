export function createInitialState() {
  return {
    mode: 'exterior',
    view: 'exterior',
    zone: null,
    part: null,
    amount: 0,
    overlay: true,
    topic: 'comms',
  };
}

// 返回原状态时，当前操作由相机、播放器或弹窗直接处理。
export function nextSelection(state, { mode, view, deck, zone, topic, action }) {
  if (mode) {
    return {
      ...state,
      mode,
      view: mode === 'ortho' ? 'side' : mode === 'cabin' ? 'main' : mode === 'mission' ? 'exterior' : mode,
      zone: null,
      part: null,
      amount: 0,
      topic: mode === 'mission' ? 'comms' : state.topic,
    };
  }
  if (view) return { ...state, view };
  if (deck) return { ...state, view: deck, zone: null };
  if (zone) return { ...state, zone };
  if (topic) return { ...state, topic };
  if (action === 'overlay') return { ...state, overlay: !state.overlay };
  return state;
}
