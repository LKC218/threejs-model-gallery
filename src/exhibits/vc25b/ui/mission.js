const scenes = {
  comms: {
    labels: ['空中履职', '安全联络', '地面协作'],
    text: '空中与地面保持联系，支持飞行期间的公务沟通。',
  },
  continuity: {
    labels: ['履行职责', '持续协作', '任务延续'],
    text: '人员在飞行期间可以继续履职，并与地面团队协作。',
  },
  protection: {
    labels: ['乘员安全', '航空器安全', '任务保障'],
    text: '航空器防护服务于乘员安全与任务保障。图形仅表示这些目标。',
  },
};
export function createMission(canvas, update) {
  let id = 'comms',
    elapsed = 0,
    started = 0,
    playing = false,
    frame = 0;
  const duration = 12000;
  function draw(now = performance.now()) {
    if (playing) {
      elapsed = Math.max(0, Math.min(duration, now - started));
      if (elapsed >= duration) playing = false;
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const d = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const c = canvas.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    const t = elapsed / duration,
      m = Math.min(w / 550, h / 280, 1.35);
    c.save();
    c.translate(w / 2, h * 0.51);
    c.scale(m, m);
    const protection = id === 'protection';
    const positions = protection
      ? [
          [-145, 16],
          [0, -22],
          [145, 16],
        ]
      : [
          [-157, 10],
          [0, -29],
          [157, 10],
        ];
    c.lineWidth = 1;
    c.strokeStyle = '#91a8b1';
    c.setLineDash([3, 5]);
    c.beginPath();
    c.ellipse(0, 0, 207, 68, -0.08, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    if (protection) {
      for (let j = 0; j < 3; j++) {
        c.strokeStyle = 'rgba(55,101,113,' + (0.18 + t * 0.3) + ')';
        c.beginPath();
        c.ellipse(0, -4, 62 + j * 50, 42 + j * 22, 0, 0, Math.PI * 2);
        c.stroke();
      }
    } else {
      c.strokeStyle = '#6d8895';
      c.beginPath();
      positions.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.stroke();
      const segment = Math.min(1, Math.floor(t * 2)),
        u = t * 2 - segment,
        a = positions[segment],
        b = positions[segment + 1];
      c.fillStyle = '#c35332';
      c.beginPath();
      c.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 6, 0, 7);
      c.fill();
    }
    positions.forEach(([x, y], i) => {
      c.fillStyle = '#f5f6f1';
      c.strokeStyle = '#425e6f';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, 22, 0, 7);
      c.fill();
      c.stroke();
      c.fillStyle = '#334f62';
      c.beginPath();
      c.arc(x, y, 5, 0, 7);
      c.fill();
      if (protection) {
        c.strokeStyle = '#b25232';
        c.beginPath();
        c.arc(x, y, 25 + 5 * t, 0, 7);
        c.stroke();
      }
      c.fillStyle = '#243e50';
      c.font = '600 15px "Microsoft YaHei",sans-serif';
      c.textAlign = 'center';
      c.fillText(scenes[id].labels[i], x, y + 54);
    });
    c.restore();
    update({ elapsed, playing, duration, description: scenes[id].text });
    if (playing) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
  }
  function reset() {
    cancelAnimationFrame(frame);
    playing = false;
    elapsed = 0;
    draw();
  }
  return {
    set(k) {
      id = k;
      reset();
    },
    toggle() {
      if (playing) {
        elapsed = Math.min(duration, performance.now() - started);
        playing = false;
        cancelAnimationFrame(frame);
      } else {
        if (elapsed >= duration) elapsed = 0;
        started = performance.now() - elapsed;
        playing = true;
      }
      draw();
    },
    reset,
    draw,
  };
}
