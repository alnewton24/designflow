// mindmap.js - draws the mind map in the browser with SVG.
// Ideas are bubbles, links are lines. Dragging a bubble saves its position;
// "Connect ideas" mode links two bubbles. Changes are sent to /api with fetch().
(function () {
  const svg = document.getElementById('mindmap');
  const dataEl = document.getElementById('mindmap-data');
  if (!svg || !dataEl) return;

  const data = JSON.parse(dataEl.textContent);
  const statusEl = document.getElementById('map-status');
  const connectBtn = document.getElementById('connect-btn');
  const NS = 'http://www.w3.org/2000/svg';
  const W = 1000;
  const H = 600;

  // One color per category so related ideas stand out.
  const palette = ['#0f766e', '#7c3aed', '#c2410c', '#1d4ed8', '#be185d', '#4d7c0f', '#b45309', '#0369a1'];
  const categories = [...new Set(data.ideas.map((i) => i.category))];
  const colorFor = (cat) => palette[categories.indexOf(cat) % palette.length];

  // Ideas that were never placed get a tidy grid position.
  data.ideas.forEach((idea, n) => {
    if (idea.x === null || idea.y === null) {
      const cols = 5;
      idea.x = 110 + (n % cols) * 190;
      idea.y = 80 + Math.floor(n / cols) * 110;
    }
  });

  const byId = new Map(data.ideas.map((i) => [i.id, i]));
  let connectMode = false;
  let firstPick = null;

  function setStatus(text) { statusEl.textContent = text; }

  // Send JSON to the server and report problems instead of failing silently.
  async function send(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Request failed');
    return json;
  }

  // Convert a mouse position on screen into SVG coordinates.
  function toSvgPoint(evt) {
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }

  const lineLayer = document.createElementNS(NS, 'g');
  const nodeLayer = document.createElementNS(NS, 'g');
  svg.append(lineLayer, nodeLayer);

  function drawLinks() {
    lineLayer.replaceChildren();
    data.links.forEach((link) => {
      const a = byId.get(link.from_idea);
      const b = byId.get(link.to_idea);
      if (!a || !b) return;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
      line.setAttribute('class', 'map-link');
      line.addEventListener('click', async () => {
        if (!confirm('Remove this connection?')) return;
        try {
          await send('DELETE', `/api/projects/${data.projectId}/links/${link.id}`);
          data.links = data.links.filter((l) => l.id !== link.id);
          drawLinks();
          setStatus('Connection removed.');
        } catch (err) { setStatus('Could not remove: ' + err.message); }
      });
      lineLayer.append(line);
    });
  }

  function drawNodes() {
    nodeLayer.replaceChildren();
    data.ideas.forEach((idea) => {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'map-node' + (firstPick === idea.id ? ' picked' : ''));
      g.setAttribute('transform', `translate(${idea.x}, ${idea.y})`);

      // textContent (not innerHTML) so idea titles are always shown as plain text.
      const label = idea.title.length > 24 ? idea.title.slice(0, 23) + '…' : idea.title;
      const width = Math.max(90, label.length * 8 + 28);

      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', -width / 2); rect.setAttribute('y', -22);
      rect.setAttribute('width', width); rect.setAttribute('height', 44);
      rect.setAttribute('rx', 22);
      rect.setAttribute('fill', colorFor(idea.category));

      const text = document.createElementNS(NS, 'text');
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.textContent = label;

      const tip = document.createElementNS(NS, 'title');
      tip.textContent = `${idea.title} (${idea.category})`;

      g.append(rect, text, tip);
      attachDrag(g, idea);
      nodeLayer.append(g);
    });
  }

  function attachDrag(g, idea) {
    let start = null;
    let moved = false;

    g.addEventListener('pointerdown', (evt) => {
      const p = toSvgPoint(evt);
      start = { px: p.x, py: p.y, x: idea.x, y: idea.y };
      moved = false;
      g.setPointerCapture(evt.pointerId);
    });

    g.addEventListener('pointermove', (evt) => {
      if (!start) return;
      const p = toSvgPoint(evt);
      const dx = p.x - start.px;
      const dy = p.y - start.py;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      idea.x = Math.min(Math.max(start.x + dx, 40), W - 40);
      idea.y = Math.min(Math.max(start.y + dy, 30), H - 30);
      g.setAttribute('transform', `translate(${idea.x}, ${idea.y})`);
      drawLinks();
    });

    g.addEventListener('pointerup', async () => {
      if (!start) return;
      start = null;
      if (moved) {
        try {
          await send('POST', `/api/projects/${data.projectId}/ideas/${idea.id}/position`, { x: idea.x, y: idea.y });
          setStatus('Position saved.');
        } catch (err) { setStatus('Could not save position: ' + err.message); }
      } else if (connectMode) {
        await pick(idea);
      }
    });
  }

  // Connect mode: first click picks an idea, second click links it to another one.
  async function pick(idea) {
    if (firstPick === null) {
      firstPick = idea.id;
      setStatus(`Selected "${idea.title}". Now click the idea to connect it to.`);
    } else if (firstPick === idea.id) {
      firstPick = null;
      setStatus('Selection cleared.');
    } else {
      try {
        const res = await send('POST', `/api/projects/${data.projectId}/links`, { from: firstPick, to: idea.id });
        if (!data.links.some((l) => l.id === res.link.id)) data.links.push(res.link);
        setStatus('Ideas connected.');
      } catch (err) { setStatus('Could not connect: ' + err.message); }
      firstPick = null;
      drawLinks();
    }
    drawNodes();
  }

  connectBtn.addEventListener('click', () => {
    connectMode = !connectMode;
    firstPick = null;
    connectBtn.classList.toggle('active', connectMode);
    connectBtn.textContent = connectMode ? 'Done connecting' : 'Connect ideas';
    setStatus(connectMode ? 'Click an idea, then click another idea to connect them.' : 'Drag ideas to arrange them.');
    drawNodes();
  });

  drawLinks();
  drawNodes();
})();
