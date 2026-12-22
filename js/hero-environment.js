/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — HERO ENVIRONMENT
 * Generative Three.js visual environment expressing bioelectricity,
 * morphogenesis, and interconnected intelligence.
 * Gracefully degrades to a static CSS fallback when WebGL is unavailable.
 */

(function () {
  'use strict';

  const CANVAS_ID = 'hero-canvas';
  const FALLBACK_ID = 'hero-fallback';
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let scene, camera, renderer, composer;
  let nodes = [], edges = [], particles = [];
  let nodeMeshes = [], edgeMeshes = [], particleMeshes = [];
  let clock, time = 0;
  let animationId;
  let isInitialized = false;

  // Configuration
  const CONFIG = {
    nodeCount: REDUCED_MOTION ? 12 : 28,
    edgeConnectionDistance: 2.6,
    particleCount: REDUCED_MOTION ? 40 : 120,
    baseColor: 0x22d3ee, // electric cyan
    accentColor: 0x14b8a6, // luminous teal
    warmColor: 0xb87333, // antique copper
    speed: REDUCED_MOTION ? 0.3 : 0.6,
    floatSpeed: 0.5,
    pulseSpeed: 1.2,
  };

  // ── Vector math helpers ───────────────────────────────────────────────
  function lerp(a, b, t) { return a + (b - a) * t; }
  function randomRange(min, max) { return Math.random() * (max - min) + min; }

  // ── Node: a point in the living network ───────────────────────────────
  class Node {
    constructor(x, y, z, radius) {
      this.position = new THREE.Vector3(x, y, z);
      this.originalPosition = this.position.clone();
      this.velocity = new THREE.Vector3(
        randomRange(-0.02, 0.02),
        randomRange(-0.02, 0.02),
        randomRange(-0.02, 0.02)
      );
      this.radius = radius || randomRange(0.04, 0.12);
      this.phase = randomRange(0, Math.PI * 2);
      this.pulseOffset = randomRange(0, Math.PI * 2);
      this.color = new THREE.Color(CONFIG.baseColor);
      this.intensity = 1;
    }

    update(t) {
      // Gentle floating motion
      this.position.x = this.originalPosition.x + Math.sin(t * 0.5 + this.phase) * 0.15;
      this.position.y = this.originalPosition.y + Math.cos(t * 0.4 + this.phase) * 0.15;
      this.position.z = this.originalPosition.z + Math.sin(t * 0.3 + this.phase) * 0.1;

      // Pulsing intensity
      this.intensity = 0.5 + 0.5 * Math.sin(t * CONFIG.pulseSpeed + this.pulseOffset);
    }
  }

  // ── Edge: connection between two nodes ────────────────────────────────
  class Edge {
    constructor(nodeA, nodeB) {
      this.nodeA = nodeA;
      this.nodeB = nodeB;
      this.strength = 0;
      this.maxStrength = randomRange(0.3, 1);
      this.pulsePosition = 0;
      this.pulseSpeed = randomRange(0.02, 0.06);
      this.active = false;
    }

    update(t) {
      const dx = this.nodeB.position.x - this.nodeA.position.x;
      const dy = this.nodeB.position.y - this.nodeA.position.y;
      const dz = this.nodeB.position.z - this.nodeA.position.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Randomly activate pulses traveling along edges
      if (!this.active && Math.random() < 0.008) {
        this.active = true;
        this.pulsePosition = 0;
      }

      if (this.active) {
        this.pulsePosition += this.pulseSpeed;
        if (this.pulsePosition > 1) {
          this.pulsePosition = 0;
          this.active = false;
        }
      }

      // Strength based on distance and pulse
      this.strength = Math.max(0, 1 - distance / CONFIG.edgeConnectionDistance);
      if (this.active) {
        this.strength = Math.min(1, this.strength + 0.5 * (1 - Math.abs(this.pulsePosition - 0.5) * 2));
      }
    }
  }

  // ── Initialize Three.js scene ─────────────────────────────────────────
  function init() {
    const canvas = document.getElementById(CANVAS_ID);
    const fallback = document.getElementById(FALLBACK_ID);
    if (!canvas || !fallback) return;

    // Check WebGL support
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
      if (!gl) throw new Error('WebGL not supported');
    } catch (e) {
      enableFallback();
      return;
    }

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a0f, 0.35);

    camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 1.5, 4);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Ambient light
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.25);
    scene.add(ambientLight);

    // Key light
    const keyLight = new THREE.DirectionalLight(0x22d3ee, 0.8);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    // Fill light
    const fillLight = new THREE.DirectionalLight(0xb87333, 0.4);
    fillLight.position.set(-3, -2, 2);
    scene.add(fillLight);

    // Create nodes in a spherical / organic arrangement
    createNodes();
    createEdges();
    createParticles();

    clock = new THREE.Clock();
    isInitialized = true;

    // Hide fallback, show canvas
    fallback.style.opacity = '0';
    canvas.style.opacity = '1';

    animate();
    window.addEventListener('resize', onWindowResize);
  }

  function createNodes() {
    const group = new THREE.Group();
    const geometry = new THREE.SphereGeometry(1, 16, 16);

    for (let i = 0; i < CONFIG.nodeCount; i++) {
      // Distribute nodes in an organic cloud
      const phi = Math.acos(-1 + (2 * i) / CONFIG.nodeCount);
      const theta = Math.sqrt(CONFIG.nodeCount * Math.PI) * phi;
      const radius = 2.2;

      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.sin(phi) * Math.sin(theta);
      const z = radius * Math.cos(phi);

      // Add organic jitter
      const jitter = 0.35;
      const node = new Node(
        x + (Math.random() - 0.5) * jitter,
        y + (Math.random() - 0.5) * jitter,
        z + (Math.random() - 0.5) * jitter
      );
      nodes.push(node);

      const material = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: node.intensity,
        roughness: 0.1,
        metalness: 0.8,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.scale.setScalar(node.radius);
      mesh.position.copy(node.position);
      group.add(mesh);
      nodeMeshes.push({ mesh, material, node });
    }

    scene.add(group);
  }

  function createEdges() {
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const colors = [];
    const strengths = [];

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].position.x - nodes[j].position.x;
        const dy = nodes[i].position.y - nodes[j].position.y;
        const dz = nodes[i].position.z - nodes[j].position.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (distance < CONFIG.edgeConnectionDistance) {
          const edge = new Edge(nodes[i], nodes[j]);
          edges.push(edge);

          positions.push(nodes[i].position.x, nodes[i].position.y, nodes[i].position.z);
          positions.push(nodes[j].position.x, nodes[j].position.y, nodes[j].position.z);

          const color = new THREE.Color(CONFIG.baseColor);
          colors.push(color.r, color.g, color.b);
          colors.push(color.r, color.g, color.b);

          strengths.push(0, 0);
        }
      }
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strengths, 1));

    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
    });

    const lineMesh = new THREE.LineSegments(geometry, material);
    scene.add(lineMesh);
    edgeMeshes.push({ mesh: lineMesh, geometry, material });
  }

  function createParticles() {
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    const colors = [];
    const sizes = [];

    for (let i = 0; i < CONFIG.particleCount; i++) {
      positions.push(randomRange(-4, 4), randomRange(-3, 3), randomRange(-5, 1));
      const color = Math.random() > 0.5 ? CONFIG.baseColor : CONFIG.accentColor;
      const c = new THREE.Color(color);
      colors.push(c.r, c.g, c.b);
      sizes.push(randomRange(0.01, 0.04));
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));

    const material = new THREE.PointsMaterial({
      size: 0.03,
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
    });

    const particleSystem = new THREE.Points(geometry, material);
    scene.add(particleSystem);
    particleMeshes.push({ mesh: particleSystem, geometry, material });
  }

  // ── Animation loop ────────────────────────────────────────────────────
  function animate() {
    if (!isInitialized) return;
    animationId = requestAnimationFrame(animate);

    time += clock.getDelta() * CONFIG.speed;

    // Update nodes
    nodeMeshes.forEach(({ mesh, material, node }) => {
      node.update(time);
      mesh.position.copy(node.position);
      material.emissiveIntensity = node.intensity * 1.5;
      // Color shift between cyan and teal over time
      const hueShift = 0.5 + 0.5 * Math.sin(time * 0.3 + node.phase);
      material.color.lerpColors(
        new THREE.Color(CONFIG.baseColor),
        new THREE.Color(CONFIG.accentColor),
        hueShift
      );
      material.emissive.copy(material.color);
    });

    // Update edges
    edgeMeshes.forEach(({ mesh, geometry }) => {
      const positions = geometry.attributes.position.array;
      const strengths = geometry.attributes.strength.array;
      let posIdx = 0;
      let strIdx = 0;

      edges.forEach((edge, i) => {
        edge.update(time);

        // Update line positions
        positions[posIdx++] = edge.nodeA.position.x;
        positions[posIdx++] = edge.nodeA.position.y;
        positions[posIdx++] = edge.nodeA.position.z;
        positions[posIdx++] = edge.nodeB.position.x;
        positions[posIdx++] = edge.nodeB.position.y;
        positions[posIdx++] = edge.nodeB.position.z;

        // Update strength (opacity)
        strengths[strIdx++] = edge.strength * 0.4;
        strengths[strIdx++] = edge.strength * 0.4;
      });

      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.strength.needsUpdate = true;
      mesh.material.opacity = 0.25 + 0.15 * Math.sin(time * 0.5);
    });

    // Slowly rotate particles
    particleMeshes.forEach(({ mesh }) => {
      mesh.rotation.y = time * 0.08;
      mesh.rotation.x = time * 0.04;
    });

    // Slow camera drift
    camera.position.x = Math.sin(time * 0.15) * 0.3;
    camera.position.y = Math.cos(time * 0.12) * 0.3;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  }

  function onWindowResize() {
    if (!isInitialized) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function enableFallback() {
    const fallback = document.getElementById(FALLBACK_ID);
    const canvas = document.getElementById(CANVAS_ID);
    if (canvas) canvas.style.display = 'none';
    if (fallback) fallback.classList.add('active');
  }

  // ── Public API ────────────────────────────────────────────────────────
  window.HeroEnvironment = {
    init,
    destroy() {
      if (animationId) cancelAnimationFrame(animationId);
      isInitialized = false;
      window.removeEventListener('resize', onWindowResize);
    },
  };

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();