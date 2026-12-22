/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — ENVIRONMENT BASE
 * Shared Three.js foundation for all publication-specific visual environments.
 * Provides WebGL setup, lighting, post-processing, resize handling, and graceful fallback.
 */

(function () {
  'use strict';

  // ── Base Environment Class ────────────────────────────────────────────
  class BaseEnvironment {
    constructor({ canvasId, fallbackId, reducedMotion = false }) {
      this.canvasId = canvasId;
      this.fallbackId = fallbackId;
      this.reducedMotion = reducedMotion;
      this.isMobile = window.innerWidth <= 780;
      this.speed = reducedMotion ? 0.3 : 0.6;

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.clock = null;
      this.time = 0;
      this.animationId = null;
      this.isInitialized = false;
      this.visibilityPaused = false;

      this.canvas = document.getElementById(canvasId);
      this.fallback = document.getElementById(fallbackId);

      this.meshes = []; // { mesh, material, update }
      this.lights = [];
      this.postProcess = null;
    }

    // ── WebGL support check ─────────────────────────────────────────────
    checkWebGL() {
      try {
        const test = document.createElement('canvas');
        const gl = test.getContext('webgl') || test.getContext('experimental-webgl');
        if (!gl) throw new Error('WebGL not supported');
        return true;
      } catch (e) {
        return false;
      }
    }

    // ── Initialize Three.js scene ───────────────────────────────────────
    init() {
      if (!this.canvas || !this.fallback) return;

      if (!this.checkWebGL()) {
        this.enableFallback();
        return;
      }

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x0a0a0f, 0.35);

      this.camera = new THREE.PerspectiveCamera(
        55,
        window.innerWidth / window.innerHeight,
        0.1,
        100
      );
      this.camera.position.set(0, 1.5, 4);
      this.camera.lookAt(0, 0, 0);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? 1.5 : 2));
      this.renderer.toneMapping = THREE.ReinhardToneMapping;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      this.createLights();
      this.createContent();

      this.clock = new THREE.Clock();
      this.isInitialized = true;

      // Hide fallback, show canvas
      this.fallback.style.opacity = '0';
      this.canvas.style.opacity = '1';

      // Pause animation when page is hidden (battery optimization)
      document.addEventListener('visibilitychange', () => {
        this.visibilityPaused = document.hidden;
      });

      this.animate();
      window.addEventListener('resize', () => this.onWindowResize());
    }

    // ── Subclasses override to create lights ────────────────────────────
    createLights() {
      const ambient = new THREE.AmbientLight(0xffffff, 0.25);
      this.scene.add(ambient);
      this.lights.push(ambient);

      const key = new THREE.DirectionalLight(0x22d3ee, 0.8);
      key.position.set(3, 5, 4);
      this.scene.add(key);
      this.lights.push(key);

      const fill = new THREE.DirectionalLight(0xb87333, 0.4);
      fill.position.set(-3, -2, 2);
      this.scene.add(fill);
      this.lights.push(fill);
    }

    // ── Subclasses override to create content ───────────────────────────
    createContent() {
      // Override in subclass
    }

    // ── Subclasses override to update content ───────────────────────────
    updateContent(t) {
      // Override in subclass
    }

    // ── Animation loop ──────────────────────────────────────────────────
    animate() {
      if (!this.isInitialized) return;
      this.animationId = requestAnimationFrame(() => this.animate());

      if (!this.visibilityPaused) {
        this.time += this.clock.getDelta() * this.speed;
        this.updateContent(this.time);
      }

      this.renderer.render(this.scene, this.camera);
    }

    onWindowResize() {
      if (!this.isInitialized) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    enableFallback() {
      if (this.canvas) this.canvas.style.display = 'none';
      if (this.fallback) this.fallback.classList.add('active');
    }

    destroy() {
      if (this.animationId) cancelAnimationFrame(this.animationId);
      this.isInitialized = false;
      window.removeEventListener('resize', () => this.onWindowResize());

      // Dispose geometries and materials
      this.meshes.forEach(({ mesh, material }) => {
        if (mesh.geometry) mesh.geometry.dispose();
        if (Array.isArray(material)) {
          material.forEach((m) => m.dispose());
        } else if (material) {
          material.dispose();
        }
      });
      this.meshes = [];

      this.lights.forEach((light) => this.scene.remove(light));
      this.lights = [];

      if (this.renderer) {
        this.renderer.dispose();
        this.renderer = null;
      }
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────
  function lerp(a, b, t) { return a + (b - a) * t; }
  function randomRange(min, max) { return Math.random() * (max - min) + min; }

  // ── Public API ────────────────────────────────────────────────────────
  window.BaseEnvironment = BaseEnvironment;
  window.envHelpers = { lerp, randomRange };
})();