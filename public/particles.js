// ========== AIMS AMBIENT PARALLAX PARTICLES ==========
// Lightweight parallax particle system for inner pages
// Matches the login page's Antigravity-style depth effect

(function() {
  if (!document.querySelector('.sidebar')) return;

  const canvas = document.createElement('canvas');
  canvas.id = 'ambientParticles';
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:0;pointer-events:none;';
  document.body.insertBefore(canvas, document.body.firstChild);

  // Ensure layout elements sit above the canvas
  const sidebar = document.querySelector('.sidebar');
  const main = document.querySelector('.main-content');
  if (sidebar) sidebar.style.position = 'fixed';
  if (main) main.style.position = 'relative';

  const ctx = canvas.getContext('2d');
  let W, H, particles = [];
  let mouseX = 0, mouseY = 0;
  let smoothX = 0, smoothY = 0;

  const COLORS = [
    { r: 255, g: 255, b: 255 }, // Pure White
    { r: 226, g: 232, b: 240 }, // Slate Light
    { r: 156, g: 163, b: 175 }, // Cool Gray
    { r: 75, g: 85, b: 99 },    // Charcoal
    { r: 30, g: 41, b: 59 }     // Deep Slate
  ];

  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function Particle() {
    this.baseX = Math.random() * W;
    this.baseY = Math.random() * H;
    this.x = this.baseX;
    this.y = this.baseY;
    this.depth = Math.random();
    this.size = this.depth * 2.5 + 0.5;
    this.driftX = (Math.random() - 0.5) * 0.2;
    this.driftY = (Math.random() - 0.5) * 0.2;
    const c = COLORS[Math.floor(Math.random() * COLORS.length)];
    this.color = c;
    this.alpha = this.depth * 0.15 + 0.04;
    this.shape = Math.random() > 0.5 ? 'circle' : 'dash';
    this.rotation = Math.random() * Math.PI * 2;
    this.rotSpeed = (Math.random() - 0.5) * 0.008;
  }

  function init() {
    resize();
    particles = [];
    const count = Math.floor((W * H) / 16000);
    for (let i = 0; i < count; i++) particles.push(new Particle());
  }

  function draw() {
    smoothX += (mouseX - smoothX) * 0.04;
    smoothY += (mouseY - smoothY) * 0.04;
    const offsetX = (smoothX - W / 2) / (W / 2);
    const offsetY = (smoothY - H / 2) / (H / 2);

    ctx.clearRect(0, 0, W, H);

    for (const p of particles) {
      p.baseX += p.driftX;
      p.baseY += p.driftY;
      p.rotation += p.rotSpeed;

      if (p.baseX < -20) p.baseX = W + 20;
      if (p.baseX > W + 20) p.baseX = -20;
      if (p.baseY < -20) p.baseY = H + 20;
      if (p.baseY > H + 20) p.baseY = -20;

      const parallaxStrength = p.depth * 20;
      p.x = p.baseX + offsetX * parallaxStrength;
      p.y = p.baseY + offsetY * parallaxStrength;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = p.alpha;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${p.color.r}, ${p.color.g}, ${p.color.b})`;
        ctx.fill();
      } else {
        ctx.strokeStyle = `rgb(${p.color.r}, ${p.color.g}, ${p.color.b})`;
        ctx.lineWidth = Math.max(0.8, p.size * 0.5);
        ctx.beginPath();
        ctx.moveTo(-p.size * 2, 0);
        ctx.lineTo(p.size * 2, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', init);
  document.addEventListener('mousemove', e => {
    mouseX = e.clientX;
    mouseY = e.clientY;
  });
  init();
  draw();
})();
