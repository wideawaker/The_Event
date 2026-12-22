/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — ESCAPE VELOCITY VOLUME 1 ENVIRONMENT
 * Bioelectricity and Morphogenesis: an organic biological environment.
 *
 * Visual metaphors:
 * - Cellular networks (nodes as cells, edges as gap junctions)
 * - Bioelectric signal propagation (traveling pulses along edges)
 * - Branching morphogenetic structures (tree-like growth patterns)
 * - Cellular organisation (local clustering, emergent form)
 * - Patterns emerging from local interactions (no central control)
 */

(function () {
  'use strict';

  const { BaseEnvironment } = window;
  const { lerp, randomRange } = window.envHelpers;

  const DEFAULT_CANVAS_ID = 'hero-canvas';
  const DEFAULT_FALLBACK_ID = 'hero-fallback';

  class EV1Environment extends BaseEnvironment {
    constructor(options = {}) {
      super({
        canvasId: options.canvasId || DEFAULT_CANVAS_ID,
        fallbackId: options.fallbackId || DEFAULT_FALLBACK_ID,
        reducedMotion: options.reducedMotion || false,
      });

      this.config = {
        nodeCount: this.isMobile ? 20 : (this.reducedMotion ? 20 : 42),
        connectionDistance: this.isMobile ? 1.8 : 2.2,
        baseColor: 0x22d3ee, // electric cyan
        accentColor: 0x14b8a6, // luminous teal
        speed: this.reducedMotion ? 0.3 : 0.6,
        signalSpeed: 0.05,
        branchGrowth: 0.0,
        clusterRadius: 2.0,
      };

      this.nodes = [];
      this.edges = [];
      this.nodeMeshes = [];
      this.edgeMesh = null;
      this.signals = []; // Traveling bioelectric signals
      this.time = 0;
    }

    createLights() {
      // Cool cyan/teal lighting for bioelectricity
      const ambient = new THREE.AmbientLight(0xffffff, 0.2);
      this.scene.add(ambient);
      this.lights.push(ambient);

      const key = new THREE.DirectionalLight(0x22d3ee, 0.9);
      key.position.set(3, 5, 4);
      this.scene.add(key);
      this.lights.push(key);

      const fill = new THREE.DirectionalLight(0x14b8a6, 0.4);
      fill.position.set(-3, -2, 2);
      this.scene.add(fill);
      this.lights.push(fill);

      // Glow light
      const glow = new THREE.PointLight(0x22d3ee, 0.6, 10);
      glow.position.set(0, 0, 0);
      this.scene.add(glow);
      this.lights.push(glow);
    }

    createContent() {
      this.createNodes();
      this.createEdges();
    }

    createNodes() {
      const group = new THREE.Group();
      const geometry = new THREE.SphereGeometry(1, 10, 10); // Soft, cellular

      // Distribute nodes in organic clusters
      const clusterCount = 4;
      const clusters = [];
      for (let c = 0; c < clusterCount; c++) {
        clusters.push({
          center: new THREE.Vector3(
            randomRange(-1.5, 1.5),
            randomRange(-1.5, 1.5),
            randomRange(-1.5, 1.5)
          ),
          spread: randomRange(0.6, 1.2),
        });
      }

      for (let i = 0; i < this.config.nodeCount; i++) {
        const cluster = clusters[i % clusterCount];
        const node = {
          position: new THREE.Vector3(
            cluster.center.x + (Math.random() - 0.5) * cluster.spread,
            cluster.center.y + (Math.random() - 0.5) * cluster.spread,
            cluster.center.z + (Math.random() - 0.5) * cluster.spread
          ),
          originalPosition: null,
          phase: randomRange(0, Math.PI * 2),
          radius: randomRange(0.04, 0.11),
          clusterIndex: i % clusterCount,
          voltage: randomRange(0, 1), // Bioelectric potential
          voltageTarget: randomRange(0, 1),
        };
        node.originalPosition = node.position.clone();
        this.nodes.push(node);

        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(this.config.baseColor),
          emissive: new THREE.Color(this.config.baseColor),
          emissiveIntensity: 0,
          roughness: 0.2,
          metalness: 0.6,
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

          // Connect nodes within the same cluster or nearby across clusters
          const sameCluster = this.nodes[i].clusterIndex === this.nodes[j].clusterIndex;
          const connectDistance = sameCluster ? this.config.connectionDistance : this.config.connectionDistance * 0.6;

          if (distance < connectDistance) {
            const edge = {
              nodeA: this.nodes[i],
              nodeB: this.nodes[j],
              strength: 0,
              pulsePosition: 0,
              pulseSpeed: randomRange(0.03, 0.08),
              active: false,
              sameCluster,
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
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
      });

      this.edgeMesh = new THREE.LineSegments(geometry, material);
      this.scene.add(this.edgeMesh);
    }

    // ── Bioelectric signal propagation ──────────────────────────────────
    spawnSignal() {
      // Pick a random edge to start a signal
      if (this.edges.length === 0) return;
      const edge = this.edges[Math.floor(Math.random() * this.edges.length)];
      this.signals.push({
        edge,
        position: 0,
        speed: randomRange(0.02, 0.06),
        color: Math.random() > 0.5 ? this.config.baseColor : this.config.accentColor,
        active: true,
      });
    }

    updateContent(t) {
      this.time += t * 0.001;

      // Periodically spawn bioelectric signals
      if (Math.random() < 0.015) {
        this.spawnSignal();
      }

      // Update nodes: cellular pulsing based on voltage
      this.nodeMeshes.forEach(({ mesh, material, node }, i) => {
        // Voltage drifts toward target
        node.voltage = lerp(node.voltage, node.voltageTarget, t * 0.002);
        if (Math.random() < 0.005) {
          node.voltageTarget = randomRange(0, 1);
        }

        // Gentle floating motion within cluster
        const float = Math.sin(this.time * 0.6 + i * 0.7) * 0.08;
        node.position.x = node.originalPosition.x + Math.cos(this.time * 0.4 + i) * float;
        node.position.y = node.originalPosition.y + Math.sin(this.time * 0.5 + i * 0.9) * float;
        node.position.z = node.originalPosition.z + Math.cos(this.time * 0.3 + i * 0.5) * float * 0.5;

        mesh.position.copy(node.position);

        // Color and intensity based on voltage (bioelectric potential)
        const v = node.voltage;
        material.color.lerpColors(
          new THREE.Color(0x0a0a0f), // Dark at low voltage
          new THREE.Color(this.config.baseColor),
          v
        );
        material.emissive.copy(material.color);
        material.emissiveIntensity = 0.3 + v * 1.5;

        // Radius pulses with voltage
        mesh.scale.setScalar(node.radius * (0.8 + v * 0.6));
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

        // Edge strength based on average voltage of connected nodes
        const avgVoltage = (edge.nodeA.voltage + edge.nodeB.voltage) / 2;
        edge.strength = avgVoltage * 0.6;

        strengths[strIdx++] = edge.strength * 0.5;
        strengths[strIdx++] = edge.strength * 0.5;
      });

      this.edgeMesh.geometry.attributes.position.needsUpdate = true;
      this.edgeMesh.geometry.attributes.strength.needsUpdate = true;
      this.edgeMesh.material.opacity = 0.4 + 0.2 * Math.sin(this.time * 0.5);

      // Update signals traveling along edges
      this.signals = this.signals.filter((s) => s.active);
      this.signals.forEach((signal) => {
        signal.position += signal.speed;
        if (signal.position > 1) {
          signal.active = false;
          // Chance to continue to a connected edge
          const { edge } = signal;
          const connected = this.edges.filter(
            (e) => e.nodeA === edge.nodeB || e.nodeB === edge.nodeA
          );
          if (connected.length > 0 && Math.random() < 0.4) {
            const nextEdge = connected[Math.floor(Math.random() * connected.length)];
            signal.edge = nextEdge;
            signal.position = 0;
          }
        }
      });

      // Slow camera drift
      this.camera.position.x = Math.sin(this.time * 0.12) * 0.3;
      this.camera.position.y = Math.cos(this.time * 0.1) * 0.3;
      this.camera.lookAt(0, 0, 0);
    }
  }

  // ── Auto-initialize ───────────────────────────────────────────────────
  function init() {
    const canvas = document.getElementById(DEFAULT_CANVAS_ID) || document.getElementById('env-canvas');
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const env = new EV1Environment({ reducedMotion });
    env.init();

    window.EV1Environment = env;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();