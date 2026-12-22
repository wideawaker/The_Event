/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — THE EVENT ENVIRONMENT
 * Phase Transition: a system approaching a threshold and transitioning
 * into a different organisational state.
 *
 * Visual metaphors:
 * - Gravitational and spatial distortion (nodes warping toward/away from center)
 * - Waves of instability (ripple effects propagating through the network)
 * - Dissolving and reorganising structures (edges breaking and reforming)
 * - Thresholds and emergent order (sudden coherence after fragmentation)
 * - Transitions from fragmentation to coherence
 */

(function () {
  'use strict';

  const { BaseEnvironment } = window;
  const { lerp, randomRange } = window.envHelpers;

  const DEFAULT_CANVAS_ID = 'hero-canvas';
  const DEFAULT_FALLBACK_ID = 'hero-fallback';

  class TheEventEnvironment extends BaseEnvironment {
    constructor(options = {}) {
      super({
        canvasId: options.canvasId || DEFAULT_CANVAS_ID,
        fallbackId: options.fallbackId || DEFAULT_FALLBACK_ID,
        reducedMotion: options.reducedMotion || false,
      });

      this.config = {
        nodeCount: this.isMobile ? 16 : (this.reducedMotion ? 16 : 36),
        connectionDistance: this.isMobile ? 2.2 : 2.8,
        baseColor: 0xb87333, // antique copper
        accentColor: 0xd9a06b, // copper soft
        speed: this.reducedMotion ? 0.3 : 0.6,
        waveSpeed: this.isMobile ? 0.6 : 1.0,
        distortionAmount: 0.0,
        coherence: 0.5, // 0 = fragmented, 1 = coherent
        coherenceTarget: 0.5,
      };

      this.nodes = [];
      this.edges = [];
      this.nodeMeshes = [];
      this.edgeMesh = null;
      this.wavePhase = 0;
      this.transitionTimer = 0;
    }

    createLights() {
      // Warm copper lighting for The Event
      const ambient = new THREE.AmbientLight(0xffffff, 0.2);
      this.scene.add(ambient);
      this.lights.push(ambient);

      const key = new THREE.DirectionalLight(0xb87333, 0.9);
      key.position.set(4, 6, 4);
      this.scene.add(key);
      this.lights.push(key);

      const fill = new THREE.DirectionalLight(0x22d3ee, 0.3);
      fill.position.set(-4, -2, 2);
      this.scene.add(fill);
      this.lights.push(fill);

      // Rim light for edge definition
      const rim = new THREE.SpotLight(0xd9a06b, 0.5);
      rim.position.set(0, 5, -5);
      rim.lookAt(0, 0, 0);
      this.scene.add(rim);
      this.lights.push(rim);
    }

    createContent() {
      this.createNodes();
      this.createEdges();
    }

    createNodes() {
      const group = new THREE.Group();
      const geometry = new THREE.IcosahedronGeometry(1, 1); // Low-poly, crystalline

      const phiIncrement = Math.PI * (3 - Math.sqrt(5)); // Golden angle
      const radius = 2.4;

      for (let i = 0; i < this.config.nodeCount; i++) {
        const y = 1 - (i / (this.config.nodeCount - 1)) * 2; // -1 to 1
        const radiusAtY = Math.sqrt(1 - y * y);
        const theta = phiIncrement * i;

        const x = Math.cos(theta) * radiusAtY * radius;
        const z = Math.sin(theta) * radiusAtY * radius;
        const yPos = y * radius;

        // Add organic jitter
        const jitter = 0.25;
        const node = {
          position: new THREE.Vector3(
            x + (Math.random() - 0.5) * jitter,
            yPos + (Math.random() - 0.5) * jitter,
            z + (Math.random() - 0.5) * jitter
          ),
          originalPosition: null,
          velocity: new THREE.Vector3(),
          phase: randomRange(0, Math.PI * 2),
          radius: randomRange(0.05, 0.14),
          targetRadius: 0,
          distortionOffset: randomRange(0, Math.PI * 2),
        };
        node.originalPosition = node.position.clone();
        this.nodes.push(node);

        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(this.config.baseColor),
          emissive: new THREE.Color(this.config.baseColor),
          emissiveIntensity: 0,
          roughness: 0.3,
          metalness: 0.9,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.scale.setScalar(node.radius);
        mesh.position.copy(node.position);
        group.add(mesh);
        this.nodeMeshes.push({ mesh, material, node });
      }

      this.scene.add(group);
    }

    createEdges() {
      const positions = [];
      const colors = [];
      const strengths = [];
      const indices = [];

      for (let i = 0; i < this.nodes.length; i++) {
        for (let j = i + 1; j < this.nodes.length; j++) {
          const dx = this.nodes[i].position.x - this.nodes[j].position.x;
          const dy = this.nodes[i].position.y - this.nodes[j].position.y;
          const dz = this.nodes[i].position.z - this.nodes[j].position.z;
          const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

          if (distance < this.config.connectionDistance) {
            const edge = {
              nodeA: this.nodes[i],
              nodeB: this.nodes[j],
              strength: 0,
              pulsePosition: 0,
              pulseSpeed: randomRange(0.01, 0.04),
              active: false,
              originalDistance: distance,
            };
            this.edges.push(edge);

            positions.push(this.nodes[i].position.x, this.nodes[i].position.y, this.nodes[i].position.z);
            positions.push(this.nodes[j].position.x, this.nodes[j].position.y, this.nodes[j].position.z);

            const color = new THREE.Color(this.config.baseColor);
            colors.push(color.r, color.g, color.b);
            colors.push(color.r, color.g, color.b);

            strengths.push(0, 0);
            indices.push(indices.length, indices.length + 1);
          }
        }
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strengths, 1));
      geometry.setIndex(indices);

      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
      });

      this.edgeMesh = new THREE.LineSegments(geometry, material);
      this.scene.add(this.edgeMesh);
    }

    updateContent(t) {
      this.wavePhase += t * 0.002 * this.config.waveSpeed;
      this.transitionTimer += t * 0.001;

      // Slowly shift coherence target to create phase transitions
      if (this.transitionTimer > 8) {
        this.config.coherenceTarget = randomRange(0.2, 0.9);
        this.transitionTimer = 0;
      }

      // Smoothly interpolate coherence
      this.config.coherence = lerp(
        this.config.coherence,
        this.config.coherenceTarget,
        t * 0.0005
      );

      // Update nodes with gravitational distortion and wave motion
      this.nodeMeshes.forEach(({ mesh, material, node }, i) => {
        // Gravitational distortion: nodes warp toward center based on coherence
        const distortion = Math.sin(this.wavePhase + node.distortionOffset) * 0.4 * (1 - this.config.coherence);
        const wave = Math.sin(this.wavePhase * 2 + i * 0.5) * 0.15 * this.config.coherence;

        const dx = node.originalPosition.x;
        const dy = node.originalPosition.y;
        const dz = node.originalPosition.z;

        // Apply distortion wave
        node.position.x = dx + Math.cos(this.wavePhase + i) * distortion + Math.sin(wave) * 0.1;
        node.position.y = dy + Math.sin(this.wavePhase + i * 0.7) * distortion + Math.cos(wave) * 0.1;
        node.position.z = dz + Math.cos(this.wavePhase + i * 0.3) * distortion * 0.5;

        // Radius pulses based on local instability
        node.targetRadius = node.radius * (0.7 + 0.6 * Math.abs(Math.sin(t * 0.5 + i)));
        mesh.scale.setScalar(lerp(mesh.scale.x, node.targetRadius, t * 0.01));
        mesh.position.copy(node.position);

        // Color shifts between copper and cyan based on coherence
        const hueShift = this.config.coherence;
        material.color.lerpColors(
          new THREE.Color(this.config.baseColor),
          new THREE.Color(this.config.accentColor),
          hueShift
        );
        material.emissive.copy(material.color);
        material.emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 0.8 + i);
      });

      // Update edges: break and reform based on coherence
      const positions = this.edgeMesh.geometry.attributes.position.array;
      const strengths = this.edgeMesh.geometry.attributes.strength.array;
      let posIdx = 0;
      let strIdx = 0;

      this.edges.forEach((edge) => {
        const dx = edge.nodeB.position.x - edge.nodeA.position.x;
        const dy = edge.nodeB.position.y - edge.nodeA.position.y;
        const dz = edge.nodeB.position.z - edge.nodeA.position.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        // Edge strength based on distance and coherence
        const baseStrength = Math.max(0, 1 - distance / this.config.connectionDistance);
        edge.strength = baseStrength * (0.3 + 0.7 * this.config.coherence);

        // Randomly activate pulses
        if (!edge.active && Math.random() < 0.005) {
          edge.active = true;
          edge.pulsePosition = 0;
        }

        if (edge.active) {
          edge.pulsePosition += edge.pulseSpeed;
          if (edge.pulsePosition > 1) {
            edge.pulsePosition = 0;
            edge.active = false;
          }
        }

        if (edge.active) {
          edge.strength = Math.min(1, edge.strength + 0.4 * (1 - Math.abs(edge.pulsePosition - 0.5) * 2));
        }

        positions[posIdx++] = edge.nodeA.position.x;
        positions[posIdx++] = edge.nodeA.position.y;
        positions[posIdx++] = edge.nodeA.position.z;
        positions[posIdx++] = edge.nodeB.position.x;
        positions[posIdx++] = edge.nodeB.position.y;
        positions[posIdx++] = edge.nodeB.position.z;

        strengths[strIdx++] = edge.strength * 0.5;
        strengths[strIdx++] = edge.strength * 0.5;
      });

      this.edgeMesh.geometry.attributes.position.needsUpdate = true;
      this.edgeMesh.geometry.attributes.strength.needsUpdate = true;
      this.edgeMesh.material.opacity = 0.3 + 0.2 * Math.sin(t * 0.4);

      // Slow camera drift
      this.camera.position.x = Math.sin(t * 0.1) * 0.4;
      this.camera.position.y = Math.cos(t * 0.08) * 0.4;
      this.camera.lookAt(0, 0, 0);
    }
  }

  // ── Auto-initialize ───────────────────────────────────────────────────
  function init() {
    const canvas = document.getElementById(DEFAULT_CANVAS_ID) || document.getElementById('env-canvas');
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const env = new TheEventEnvironment({ reducedMotion });
    env.init();

    window.TheEventEnvironment = env;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();