<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { convertSvgTo3D, type ExtrusionOptions } from '@/utils/svgTo3d';
import { SVG_PRESETS } from '@/utils/svgPresets';

// Canvas reference
const canvasContainer = ref<HTMLDivElement | null>(null);

// Preset and UI States
const activePresetId = ref('heart');
const customSvgUploaded = ref(false);
const svgText = ref('');
const svgError = ref('');
const isDragging = ref(false);
const showCodeEditor = ref(false);
const isExporting = ref(false);

// SVG Statistics
const stats = ref({
  paths: 0,
  shapes: 0,
  width: 0,
  height: 0
});

// Conversion and Material Options
const options = ref<ExtrusionOptions>({
  depth: 1.5,
  bevelEnabled: true,
  bevelThickness: 0.12,
  bevelSize: 0.05,
  bevelSegments: 4,
  curveSegments: 12,
  materialType: 'standard',
  colorMode: 'svg',
  customColor: '#00f2fe',
  metalness: 0.5,
  roughness: 0.2,
  wireframe: false,
  opacity: 1.0,
  transparent: false
});

// Light & Helper Controls
const showGrid = ref(true);
const showAxes = ref(false);
const autoRotate = ref(false);
const lightIntensity = ref(1.0);
const lightColor = ref('#ffffff');

// Three.js instances
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let renderer: THREE.WebGLRenderer;
let controls: OrbitControls;
let modelGroup: THREE.Group | null = null;
let gridHelper: THREE.GridHelper;
let axesHelper: THREE.AxesHelper;
let dirLight: THREE.DirectionalLight;
let ambientLight: THREE.AmbientLight;
let pointLight: THREE.PointLight;
let animationFrameId: number;
let resizeObserver: ResizeObserver | null = null;

// Initialize Preset
const selectPreset = (presetId: string) => {
  const preset = SVG_PRESETS.find(p => p.id === presetId);
  if (preset) {
    activePresetId.value = presetId;
    svgText.value = preset.svg;
    customSvgUploaded.value = false;
  }
};

// Handle File Input Upload
const handleFileUpload = (event: Event) => {
  const input = event.target as HTMLInputElement;
  if (!input.files || input.files.length === 0) return;
  
  const file = input.files[0];
  parseSvgFile(file);
  // Clear input value to allow uploading same file again
  input.value = '';
};

// Handle Drag & Drop Drop
const handleFileDrop = (event: DragEvent) => {
  isDragging.value = false;
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return;
  
  const file = files[0];
  if (!file.name.toLowerCase().endsWith('.svg')) {
    svgError.value = 'Please drop a valid SVG file.';
    return;
  }
  parseSvgFile(file);
};

// Common file parser
const parseSvgFile = (file: File) => {
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target?.result as string;
    if (text.includes('<svg') || text.includes('</svg>')) {
      svgText.value = text;
      customSvgUploaded.value = true;
      activePresetId.value = '';
      svgError.value = '';
    } else {
      svgError.value = 'Invalid file format. The file is not a valid SVG.';
    }
  };
  reader.onerror = () => {
    svgError.value = 'Error reading the SVG file.';
  };
  reader.readAsText(file);
};

// 3D Model Rendering
const renderModel = () => {
  if (!scene) return;

  // Clear existing model group and dispose memory
  if (modelGroup) {
    scene.remove(modelGroup);
    modelGroup.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh) {
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m: THREE.Material) => m.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      }
    });
    modelGroup = null;
  }

  if (!svgText.value) return;

  try {
    const result = convertSvgTo3D(svgText.value, options.value);
    modelGroup = result.group;
    scene.add(modelGroup);

    // Update SVG stats
    stats.value.paths = result.pathsCount;
    stats.value.shapes = result.shapesCount;
    stats.value.width = Math.round(result.originalWidth);
    stats.value.height = Math.round(result.originalHeight);
    
    svgError.value = '';
  } catch (err: any) {
    console.error('ThreeJS SVG conversion error:', err);
    svgError.value = `Conversion failed: ${err.message || 'Check SVG integrity'}`;
  }
};

// Watchers for Real-time Settings Updates
watch(options, () => {
  renderModel();
}, { deep: true });

// Debounced watcher for SVG text area changes
let debounceTimer: number | null = null;
watch(svgText, () => {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    renderModel();
  }, 400);
});

// Watchers for Visual Helpers and Lights
watch(showGrid, (val) => {
  if (gridHelper) gridHelper.visible = val;
});

watch(showAxes, (val) => {
  if (axesHelper) axesHelper.visible = val;
});

watch(lightIntensity, (val) => {
  if (dirLight) dirLight.intensity = val;
  if (pointLight) pointLight.intensity = val * 1.5;
});

watch(lightColor, (val) => {
  const color = new THREE.Color(val);
  if (dirLight) dirLight.color.copy(color);
  if (pointLight) pointLight.color.copy(color);
});

// Reset camera view
const resetCamera = () => {
  if (camera && controls) {
    camera.position.set(0, 0, 15);
    controls.target.set(0, 0, 0);
    controls.update();
  }
};

// GLTF Export Engine
const exportToGLTF = () => {
  if (!modelGroup || modelGroup.children.length === 0) {
    alert('No 3D models available to export!');
    return;
  }

  isExporting.value = true;
  const exporter = new GLTFExporter();

  exporter.parse(
    modelGroup,
    (gltf: any) => {
      const output = JSON.stringify(gltf, null, 2);
      const blob = new Blob([output], { type: 'application/json' });
      
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${activePresetId.value || 'vecto3d'}_model.gltf`;
      link.click();
      
      URL.revokeObjectURL(link.href);
      isExporting.value = false;
    },
    (err: any) => {
      console.error('GLTF Export failed:', err);
      alert('Error exporting model: ' + err);
      isExporting.value = false;
    },
    { binary: false } // export text format for easy importing
  );
};

// Initialize Three.js WebGL Scene
const initThree = () => {
  if (!canvasContainer.value) return;

  const width = canvasContainer.value.clientWidth;
  const height = canvasContainer.value.clientHeight;

  // Scene setup
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090d16); // Match body background

  // Camera setup
  camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.set(0, 0, 15);

  // Renderer setup
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasContainer.value.appendChild(renderer.domElement);

  // Controls setup
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxDistance = 60;
  controls.minDistance = 3;

  // Lights setup
  ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambientLight);

  dirLight = new THREE.DirectionalLight(new THREE.Color(lightColor.value), lightIntensity.value);
  dirLight.position.set(8, 12, 8);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 25;
  dirLight.shadow.camera.left = -8;
  dirLight.shadow.camera.right = 8;
  dirLight.shadow.camera.top = 8;
  dirLight.shadow.camera.bottom = -8;
  scene.add(dirLight);

  // Cyan-colored light to add beautiful neon depth
  pointLight = new THREE.PointLight(0x00f2fe, lightIntensity.value * 1.5, 30);
  pointLight.position.set(-6, 4, 6);
  scene.add(pointLight);

  // Grid Helper setup (Offset downwards)
  gridHelper = new THREE.GridHelper(30, 30, 0x1e293b, 0x0f172a);
  gridHelper.position.y = -6.5;
  gridHelper.visible = showGrid.value;
  scene.add(gridHelper);

  // Axes Helper setup
  axesHelper = new THREE.AxesHelper(6);
  axesHelper.visible = showAxes.value;
  scene.add(axesHelper);

  // Auto-resize handler using ResizeObserver
  resizeObserver = new ResizeObserver((entries) => {
    if (!entries || entries.length === 0) return;
    const entry = entries[0];
    const w = entry.contentRect.width;
    const h = entry.contentRect.height;
    if (camera && renderer) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  });
  resizeObserver.observe(canvasContainer.value);

  // Animation Loop
  const animate = () => {
    animationFrameId = requestAnimationFrame(animate);
    
    if (controls) controls.update();
    
    if (autoRotate.value && modelGroup) {
      modelGroup.rotation.y += 0.004;
    }
    
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  };
  animate();

  // Draw the initial model
  renderModel();
};

onMounted(() => {
  selectPreset('heart');
  initThree();
});

onBeforeUnmount(() => {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  
  if (resizeObserver && canvasContainer.value) {
    resizeObserver.unobserve(canvasContainer.value);
    resizeObserver.disconnect();
  }

  if (controls) controls.dispose();
  
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && canvasContainer.value && canvasContainer.value.contains(renderer.domElement)) {
      canvasContainer.value.removeChild(renderer.domElement);
    }
  }

  // Dispose geometries & materials
  if (modelGroup) {
    modelGroup.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh) {
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m: THREE.Material) => m.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      }
    });
  }
});
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-4 h-screen w-screen overflow-hidden bg-[#090d16]">
    
    <!-- Left Sidebar: Controls -->
    <div class="col-span-1 h-full overflow-y-auto bg-slate-900/70 border-r border-slate-800/80 p-6 flex flex-col gap-6 backdrop-blur-md z-10 select-none">
      <!-- Title -->
      <div>
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-400 to-indigo-500 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">
            V
          </div>
          <h1 class="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
            Vecto3D
          </h1>
        </div>
        <p class="text-xs text-slate-400 mt-1">Interactive 2D SVG to 3D Extrusion Engine</p>
      </div>

      <hr class="border-slate-800" />

      <!-- Section: Presets -->
      <div class="flex flex-col gap-2">
        <label class="text-xs font-semibold uppercase tracking-wider text-slate-400">1. SVG Presets</label>
        <div class="grid grid-cols-2 gap-2 mt-1">
          <button 
            v-for="p in SVG_PRESETS" 
            :key="p.id"
            @click="selectPreset(p.id)"
            class="px-3 py-2 text-xs rounded-lg border text-left transition-all duration-200"
            :class="[
              activePresetId === p.id && !customSvgUploaded
                ? 'bg-gradient-to-r from-cyan-900/50 to-indigo-900/50 border-cyan-500 text-cyan-200 font-medium shadow-inner shadow-cyan-500/10' 
                : 'bg-slate-800/50 border-slate-700/60 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
            ]"
          >
            {{ p.name }}
          </button>
        </div>
      </div>

      <!-- Section: Upload Custom SVG -->
      <div class="flex flex-col gap-2">
        <label class="text-xs font-semibold uppercase tracking-wider text-slate-400">2. Custom Vector</label>
        <div 
          class="mt-1 relative border-2 border-dashed rounded-xl p-4 transition-all duration-200 text-center flex flex-col items-center justify-center group"
          :class="[
            customSvgUploaded 
              ? 'border-indigo-500 bg-indigo-950/20' 
              : 'border-slate-700/60 bg-slate-950/20 hover:border-slate-600 hover:bg-slate-950/40'
          ]"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-6 h-6 text-slate-400 mb-2 group-hover:text-indigo-400 transition-colors">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
          </svg>
          <p class="text-xs font-medium text-slate-300">
            {{ customSvgUploaded ? 'Custom SVG Loaded' : 'Drag & Drop SVG here' }}
          </p>
          <p class="text-[10px] text-slate-500 mt-1">Or click to select file</p>
          <input 
            type="file" 
            accept=".svg" 
            @change="handleFileUpload" 
            class="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
          />
        </div>

        <!-- Raw Code Editor Accordion -->
        <div class="mt-2">
          <button 
            @click="showCodeEditor = !showCodeEditor"
            class="flex items-center justify-between w-full px-2 py-1 text-xs text-slate-400 hover:text-slate-200 transition-colors"
          >
            <span>📄 Raw SVG XML Editor</span>
            <span>{{ showCodeEditor ? '▼' : '▶' }}</span>
          </button>
          
          <div v-show="showCodeEditor" class="mt-2 transition-all duration-300">
            <textarea
              v-model="svgText"
              rows="6"
              class="w-full text-[10px] p-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-300 font-mono focus:border-cyan-500 focus:outline-none resize-y"
              placeholder="Paste SVG XML Code here..."
            ></textarea>
            <p class="text-[10px] text-slate-500 italic mt-1">Updates after 400ms delay.</p>
          </div>
        </div>
      </div>

      <hr class="border-slate-800" />

      <!-- Section: Extrusion Settings -->
      <div class="flex flex-col gap-4">
        <label class="text-xs font-semibold uppercase tracking-wider text-slate-400">3. 3D Extrusion Settings</label>
        
        <!-- Depth -->
        <div class="flex flex-col gap-1.5">
          <div class="flex justify-between text-xs text-slate-300">
            <span>Extrusion Depth (Thickness)</span>
            <span class="font-mono text-cyan-400">{{ options.depth.toFixed(1) }}</span>
          </div>
          <input 
            type="range" 
            v-model.number="options.depth" 
            min="0.1" 
            max="8.0" 
            step="0.1"
            class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
          />
        </div>

        <!-- Bevel Toggle -->
        <div class="flex items-center justify-between">
          <span class="text-xs text-slate-300">Enable Bevel Edges</span>
          <button 
            @click="options.bevelEnabled = !options.bevelEnabled"
            class="w-10 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none"
            :class="options.bevelEnabled ? 'bg-cyan-500' : 'bg-slate-700'"
          >
            <div 
              class="w-4 h-4 rounded-full bg-white transition-transform duration-200"
              :class="options.bevelEnabled ? 'translate-x-5' : 'translate-x-0'"
            ></div>
          </button>
        </div>

        <div v-show="options.bevelEnabled" class="flex flex-col gap-4 pl-3 border-l border-slate-800 transition-all">
          <!-- Bevel Size -->
          <div class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Bevel Size (Width)</span>
              <span class="font-mono text-cyan-400">{{ options.bevelSize.toFixed(2) }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.bevelSize" 
              min="0.01" 
              max="0.4" 
              step="0.01"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <!-- Bevel Thickness -->
          <div class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Bevel Thickness (Depth)</span>
              <span class="font-mono text-cyan-400">{{ options.bevelThickness.toFixed(2) }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.bevelThickness" 
              min="0.01" 
              max="0.4" 
              step="0.01"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <!-- Bevel Segments -->
          <div class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Bevel Smoothness</span>
              <span class="font-mono text-cyan-400">{{ options.bevelSegments }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.bevelSegments" 
              min="1" 
              max="8" 
              step="1"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </div>

        <!-- Curve Segments -->
        <div class="flex flex-col gap-1.5">
          <div class="flex justify-between text-xs text-slate-300">
            <span>Path Curve Precision</span>
            <span class="font-mono text-cyan-400">{{ options.curveSegments }}</span>
          </div>
          <input 
            type="range" 
            v-model.number="options.curveSegments" 
            min="4" 
            max="32" 
            step="1"
            class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
          />
        </div>
      </div>

      <hr class="border-slate-800" />

      <!-- Section: Material Settings -->
      <div class="flex flex-col gap-4">
        <label class="text-xs font-semibold uppercase tracking-wider text-slate-400">4. Shading & Materials</label>

        <!-- Material Type -->
        <div class="flex flex-col gap-1.5">
          <span class="text-xs text-slate-300">Material Shader</span>
          <select 
            v-model="options.materialType" 
            class="w-full text-xs bg-slate-800/80 border border-slate-700/60 rounded-lg p-2 text-slate-200 outline-none focus:border-cyan-500"
          >
            <option value="standard">Standard PBR Material</option>
            <option value="phong">Phong Material (Shiny)</option>
            <option value="normal">Normal Visualizer (Rainbow)</option>
            <option value="wireframe">Wireframe Mesh</option>
          </select>
        </div>

        <div v-show="options.materialType !== 'normal'" class="flex flex-col gap-4">
          <!-- Color Mode -->
          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-slate-300">Color Source</span>
            <div class="grid grid-cols-2 gap-2">
              <button 
                @click="options.colorMode = 'svg'"
                class="px-2 py-1.5 text-[11px] rounded-lg border text-center transition-colors"
                :class="options.colorMode === 'svg' ? 'bg-slate-700 border-cyan-500 text-cyan-200 font-medium' : 'bg-slate-800/50 border-slate-700/50 text-slate-400 hover:bg-slate-800'"
              >
                SVG Fill Colors
              </button>
              <button 
                @click="options.colorMode = 'custom'"
                class="px-2 py-1.5 text-[11px] rounded-lg border text-center transition-colors"
                :class="options.colorMode === 'custom' ? 'bg-slate-700 border-cyan-500 text-cyan-200 font-medium' : 'bg-slate-800/50 border-slate-700/50 text-slate-400 hover:bg-slate-800'"
              >
                Custom Color
              </button>
            </div>
          </div>

          <!-- Custom Color Picker -->
          <div v-show="options.colorMode === 'custom'" class="flex items-center gap-3">
            <input 
              type="color" 
              v-model="options.customColor" 
              class="w-8 h-8 rounded border border-slate-700 cursor-pointer bg-transparent"
            />
            <input 
              type="text" 
              v-model="options.customColor" 
              class="w-full text-xs font-mono bg-slate-950 border border-slate-800 rounded p-1.5 text-slate-300 uppercase focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <!-- Metalness -->
          <div v-show="options.materialType === 'standard'" class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Metallic Strength</span>
              <span class="font-mono text-cyan-400">{{ options.metalness.toFixed(2) }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.metalness" 
              min="0" 
              max="1" 
              step="0.05"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <!-- Roughness -->
          <div v-show="options.materialType === 'standard'" class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Roughness (Matte vs Glossy)</span>
              <span class="font-mono text-cyan-400">{{ options.roughness.toFixed(2) }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.roughness" 
              min="0" 
              max="1" 
              step="0.05"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <!-- Opacity and Transparency -->
          <div class="flex flex-col gap-1.5">
            <div class="flex justify-between text-xs text-slate-300">
              <span>Mesh Opacity</span>
              <span class="font-mono text-cyan-400">{{ Math.round(options.opacity * 100) }}%</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.opacity" 
              min="0.1" 
              max="1.0" 
              step="0.05"
              class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </div>

        <!-- Wireframe Checkbox -->
        <div class="flex items-center gap-2">
          <input 
            type="checkbox" 
            id="wireframeCheckbox" 
            v-model="options.wireframe"
            class="w-3.5 h-3.5 rounded text-cyan-500 focus:ring-0 bg-slate-950 border-slate-700"
          />
          <label for="wireframeCheckbox" class="text-xs text-slate-300 cursor-pointer">Always Render Wireframe Overlay</label>
        </div>
      </div>

      <hr class="border-slate-800" />

      <!-- Section: Environment Controls -->
      <div class="flex flex-col gap-3">
        <label class="text-xs font-semibold uppercase tracking-wider text-slate-400">5. Environment & Lights</label>
        
        <div class="grid grid-cols-2 gap-4">
          <div class="flex items-center gap-2">
            <input type="checkbox" id="gridCheckbox" v-model="showGrid" class="w-3.5 h-3.5 rounded text-cyan-500 focus:ring-0 bg-slate-950 border-slate-700" />
            <label for="gridCheckbox" class="text-xs text-slate-300 cursor-pointer">Show Grid</label>
          </div>
          <div class="flex items-center gap-2">
            <input type="checkbox" id="axesCheckbox" v-model="showAxes" class="w-3.5 h-3.5 rounded text-cyan-500 focus:ring-0 bg-slate-950 border-slate-700" />
            <label for="axesCheckbox" class="text-xs text-slate-300 cursor-pointer">Show Axes</label>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <input type="checkbox" id="rotateCheckbox" v-model="autoRotate" class="w-3.5 h-3.5 rounded text-cyan-500 focus:ring-0 bg-slate-950 border-slate-700" />
          <label for="rotateCheckbox" class="text-xs text-slate-300 cursor-pointer">Auto-rotate Model</label>
        </div>

        <!-- Lights Intensity -->
        <div class="flex flex-col gap-1.5 mt-1">
          <div class="flex justify-between text-xs text-slate-300">
            <span>Light Intensity</span>
            <span class="font-mono text-cyan-400">{{ lightIntensity.toFixed(1) }}x</span>
          </div>
          <input 
            type="range" 
            v-model.number="lightIntensity" 
            min="0.1" 
            max="3.0" 
            step="0.1"
            class="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
          />
        </div>
      </div>

      <!-- Export Actions at Bottom -->
      <div class="flex flex-col gap-2 mt-auto pt-4 border-t border-slate-800">
        <button 
          @click="exportToGLTF"
          :disabled="isExporting"
          class="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-indigo-400 hover:from-cyan-300 hover:to-indigo-300 transition-all duration-300 shadow-lg shadow-cyan-500/10 cursor-pointer active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <svg v-if="isExporting" class="animate-spin -ml-1 mr-3 h-4 w-4 text-slate-950" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-4 h-4">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          {{ isExporting ? 'Exporting...' : 'Export to GLTF (.gltf)' }}
        </button>
        
        <button 
          @click="resetCamera"
          class="w-full py-2 px-4 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 border border-slate-700/60 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
        >
          Reset Camera
        </button>
      </div>

    </div>

    <!-- Right Main Frame: 3D Viewport -->
    <div 
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="handleFileDrop"
      class="col-span-1 lg:col-span-3 h-full relative"
    >
      <!-- WebGL Canvas Container -->
      <div ref="canvasContainer" class="w-full h-full relative"></div>

      <!-- Drag & Drop overlay -->
      <div 
        v-show="isDragging" 
        class="absolute inset-0 bg-indigo-950/80 border-4 border-dashed border-indigo-500/80 flex flex-col items-center justify-center gap-3 backdrop-blur-sm z-20 pointer-events-none transition-all duration-300"
      >
        <div class="w-16 h-16 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/30">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-8 h-8">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
          </svg>
        </div>
        <p class="text-lg font-bold text-indigo-300">Drop SVG File Here</p>
        <p class="text-xs text-slate-400">Release to immediately extrude into 3D</p>
      </div>

      <!-- Statistics HUD Overlay (Floating in top right) -->
      <div class="absolute top-4 right-4 bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-xl p-4 shadow-xl z-10 text-[11px] text-slate-400 flex flex-col gap-1.5 select-none max-w-xs pointer-events-none font-mono">
        <div class="text-xs font-bold text-slate-200 border-b border-slate-800 pb-1 mb-1 font-sans">
          📊 Engine Statistics
        </div>
        <div class="flex justify-between gap-8">
          <span>Source SVG Size:</span>
          <span class="text-slate-200">{{ stats.width }} × {{ stats.height }}px</span>
        </div>
        <div class="flex justify-between gap-8">
          <span>Vector Paths:</span>
          <span class="text-slate-200">{{ stats.paths }}</span>
        </div>
        <div class="flex justify-between gap-8">
          <span>Generated Shapes:</span>
          <span class="text-slate-200">{{ stats.shapes }}</span>
        </div>
        <div class="flex justify-between gap-8">
          <span>Scale Factor:</span>
          <span class="text-slate-200">Auto-normalized</span>
        </div>
      </div>

      <!-- Instruction Overlay (Floating in bottom center) -->
      <div class="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-900/60 backdrop-blur-md border border-slate-800/60 rounded-full px-6 py-2 shadow-lg z-10 text-xs text-slate-400 pointer-events-none text-center select-none">
        🖱️ <span class="text-slate-300">Left Click + Drag</span> to rotate | <span class="text-slate-300">Right Click + Drag</span> to pan | <span class="text-slate-300">Scroll</span> to zoom
      </div>

      <!-- Error Toast (Floating bottom left) -->
      <div 
        v-show="svgError" 
        class="absolute bottom-6 left-6 bg-red-950/80 border border-red-800 rounded-xl p-4 max-w-sm shadow-xl z-20 flex gap-3 text-xs text-red-200"
      >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-5 h-5 text-red-400 shrink-0">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
        </svg>
        <div>
          <div class="font-bold text-red-300">SVG Processing Error</div>
          <div class="mt-1 opacity-90 break-words">{{ svgError }}</div>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
/* Slider styling tweaks for webkit */
input[type="range"]::-webkit-slider-thumb {
  transition: transform 0.1s ease;
}
input[type="range"]:active::-webkit-slider-thumb {
  transform: scale(1.3);
}
</style>
