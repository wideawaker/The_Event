/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — ESCAPE VELOCITY VOLUME 2 ENVIRONMENT
 * Collective Intelligence and Self-Organisation: an expansive environment.
 *
 * Visual metaphors:
 * - Recursive structures (self-similar patterns at multiple scales)
 * - Interconnected systems (dense, multi-layered network)
 * - Feedback loops (circular signal paths)
 * - Fractal organisation (branching that repeats at different scales)
 * - Distributed intelligence (no central node, emergent coherence)
 * - Emergent planetary networks (large-scale interconnectedness)
 */

(function () {
  'use strict';

  const { BaseEnvironment } = window;
  const { lerp, randomRange } = window.envHelpers;

  const DEFAULT_CANVAS_ID = 'hero-canvas';
  const DEFAULT_FALLBACK_ID = 'hero-fallback';

  class EV2Environment extends BaseEnvironment {
    constructor(options = {}) {
      super({
        canvasId: options.canvasId || DEFAULT_CANVAS_ID,
        fallbackId: options.fallbackId || DEFAULT_FALLBACK_ID,
        reducedMotion: options.reducedMotion || false,
      });

      this.config = {
        nodeCount: this.isMobile ? 24 : (this.reducedMotion ? 24 : 52),
        connectionDistance: this.isMobile ? 2.4 : 3.0,
        baseColor: 0x14b8a6, // luminous teal
        accentColor: 0x22d3ee, // electric cyan
        speed: this.reducedMotion ? 0.3 : 0.6,
        recursionDepth: this.isMobile ? 2 : 3,
        feedbackLoopChance: 0.15,
        coherence: 0.6,
      };

      this.nodes = [];
      this.edges = [];
      this.nodeMeshes = [];
      this.edgeMesh = null;
      this.rings = []; // Feedback loop rings
      this.time = 0;
    }

    createLights() {
      // Teal/cyan lighting for collective intelligence
      const ambient = new THREE.AmbientLight(0xffffff, 0.18);
      this.scene.add(ambient);
      this.lights.push(ambient);

      const key = new THREE.DirectionalLight(0x14b8a6, 0.9);
      key.position.set(4, 6, 4);
      this.scene.add(key);
      this.lights.push(key);

      const fill = new THREE.DirectionalLight(0x22d3ee, 0.4);
      fill.position.set(-4, -2, 2);
      this.scene.add(fill);
      this.lights.push(fill);

      // Hemisphere light for depth
      const hemi = new THREE.HemisphereLight(0x001a1a, 0x1a001a, 0.5);
      this.scene.add(hemi);
      this.lights.push(hemi);
    }

    createContent() {
      this.createNodes();
      this.createEdges();
      this.createRecursiveRings();
    }

    createNodes() {
      const group = new THREE.Group();
      const geometry = new THREE.IcosahedronGeometry(1, 2); // More refined than Vol 1

      // Distribute nodes in a spherical shell with recursive clustering
      const phiIncrement = Math.PI * (3 - Math.sqrt(5));
      const radius = 2.6;

      for (let i = 0; i < this.config.nodeCount; i++) {
        const y = 1 - (i / (this.config.nodeCount - 1)) * 2;
        const radiusAtY = Math.sqrt(1 - y * y);
        const theta = phiIncrement * i;

        // Add recursive clustering: nodes cluster around sub-centers
        const clusterOffset = Math.sin(i * 0.7) * 0.4;
        const x = Math.cos(theta) * radiusAtY * (radius + clusterOffset);
        const z = Math.sin(theta) * radiusAtY * (radius + clusterOffset);
        const yPos = y * (radius + clusterOffset);

        const node = {
          position: new THREE.Vector3(x, yPos, z),
          originalPosition: new THREE.Vector3(x, yPos, z),
          phase: randomRange(0, Math.PI * 2),
          radius: randomRange(0.04, 0.1),
          level: Math.floor(i / (this.config.nodeCount / this.config.recursionDepth)), // Recursion level
          coherence: randomRange(0.3, 1),
          coherenceTarget: randomRange(0.3, 1),
        };
        this.nodes.push(node);

        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(this.config.baseColor),
          emissive: new THREE.Color(this.config.baseColor),
          emissiveIntensity: 0,
          roughness: 0.15,
          metalness: 0.85,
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

      for (let i = 0; i < this.nodes.length; i++) {
        for (let j = i + 1; j < this.nodes.length; j++) {
          const dx = this.nodes[i].position.x - this.nodes[j].position.x;
          const dy = this.nodes[i].position.y - this.nodes[j].position.y;
          const dz = this.nodes[i].position.z - this.nodes[j].position.z;
          const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

          // Connect based on distance and recursion level similarity
          const levelDiff = Math.abs(this.nodes[i].level - this.nodes[j].level);
          const connectDistance = this.config.connectionDistance - levelDiff * 0.4;

          if (distance < connectDistance) {
            const edge = {
              nodeA: this.nodes[i],
              nodeB: this.nodes[j],
              strength: 0,
              pulsePosition: 0,
              pulseSpeed: randomRange(0.02, 0.05),
              active: false,
              levelDiff,
            };
            this.edges.push(edge);

            positions.push(this.nodes[i].position.x, this.nodes[i].position.y, this.nodes[i].position.z);
            positions.push(this.nodes[j].position.x, this.nodes[j].position.y, this.nodes[j].position.z);

            const color = new THREE.Color(this.config.baseColor);
            colors.push(color.r, color.g, color.b);
            colors.push(color.r, color.g, color.b);

            strengths.push(0, 0);
          }
        }
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strengths, 1));

      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
      });

      this.edgeMesh = new THREE.LineSegments(geometry, material);
      this.scene.add(this.edgeMesh);
    }

    createRecursiveRings() {
      // Feedback loop rings: circular paths that represent recursive intelligence
      const ringCount = this.reducedMotion ? 2 : 4;
      const ringGeometry = new THREE.TorusGeometry(1, 0.015, 16, 100);

      for (let r = 0; r < ringCount; r++) {
        const ringRadius = 1.2 + r * 0.8;
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(this.config.accentColor),
          emissive: new THREE.Color(this.config.accentColor),
          emissiveIntensity: 0.3,
          transparent: true,
          opacity: 0.4,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeometry, material);
        ring.rotation.x = Math.PI / 2;
        ring.rotation.z = (r / ringCount) * Math.PI;
        ring.scale.setScalar(ringRadius);
        ring.position.y = (r - ringCount / 2) * 0.6;
        this.scene.add(ring);
        this.rings.push({ mesh: ring, radius: ringRadius, rotationSpeed: randomRange(0.0002, 0.0008) });
      }
    }

    updateContent(t) {
      this.time += t * 0.001;

      // Update nodes: recursive pulsing and coherence
      this.nodeMeshes.forEach(({ mesh, material, node }, i) => {
        // Coherence drifts toward target
        node.coherence = lerp(node.coherence, node.coherenceTarget, t * 0.0015);
        if (Math.random() < 0.003) {
          node.coherenceTarget = randomRange(0.3, 1);
        }

        // Recursive motion: different levels move at different frequencies
        const levelFreq = 0.4 + node.level * 0.2;
        const float = Math.sin(this.time * levelFreq + node.phase) * 0.1;
        node.position.x = node.originalPosition.x + Math.cos(this.time * 0.3 + i * 0.5) * float;
        node.position.y = node.originalPosition.y + Math.sin(this.time * 0.5 + i * 0.7) * float;
        node.position.z = node.originalPosition.z + Math.cos(this.time * 0.4 + i * 0.3) * float;

        mesh.position.copy(node.position);

        // Color based on coherence level
        const c = node.coherence;
        material.color.lerpColors(
          new THREE.Color(0x0a0a0f),
          new THREE.Color(this.config.baseColor),
          c
        );
        material.emissive.copy(material.color);
        material.emissiveIntensity = 0.4 + c * 1.2;

        mesh.scale.setScalar(node.radius * (0.7 + c * 0.8));
      });

      // Update edges
      const positions = this.edgeMesh.geometry.attributes.position.array;
      const strengths = this.edgeMesh.geometry.attributes.strength.array;
      let posIdx = 0;
      let strIdx = 0;

      this.edges.forEach((edge) => {
        positions[posIdx++] = edge.nodeA.position.x;
        positions[posIdx++] = edge.nodeA.position.y;
        positions[posIdx++] = edge.nodeA.position.z;
        positions[posIdx++] = edge.nodeB.position.x;
        positions[posIdx++] = edge.nodeB.position.y;
        positions[posIdx++] = edge.nodeB.position.z;

        const avgCoherence = (edge.nodeA.coherence + edge.nodeB.coherence) / 2;
        edge.strength = avgCoherence * 0.7;

        strengths[strIdx++] = edge.strength * 0.5;
        strengths[strIdx++] = edge.strength * 0.5;
      });

      this.edgeMesh.geometry.attributes.position.needsUpdate = true;
      this.edgeMesh.geometry.attributes.strength.needsUpdate = true;
      this.edgeMesh.material.opacity = 0.35 + 0.15 * Math.sin(this.time * 0.4);

      // Update recursive rings (feedback loops)
      this.rings.forEach((ring) => {
        ring.mesh.rotation.y += this.time * ring.rotationSpeed * 0.5;
        ring.mesh.rotation.z += this.time * ring.rotationSpeed * 0.3;
        ring.mesh.material.opacity = 0.3 + 0.2 * Math.sin(this.time * 0.6);
      });

      // Slow camera drift - more expansive than Vol 1
      this.camera.position.x = Math.sin(this.time * 0.08) * 0.5;
      this.camera.position.y = Math.cos(this.time * 0.06) * 0.5;
      this.camera.position.z = 4 + Math.sin(this.time * 0.04) * 0.3;
      this.camera.lookAt(0, 0, 0);
    }
  }

  // ── Auto-initialize ───────────────────────────────────────────────────
  function init() {
    const canvas = document.getElementById(DEFAULT_CANVAS_ID) || document.getElementById('env-canvas');
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const env = new EV2Environment({ reducedMotion });
    env.init();

    window.EV2Environment = env;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();