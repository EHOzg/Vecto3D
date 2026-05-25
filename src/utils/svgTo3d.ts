import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

export interface ExtrusionOptions {
  depth: number;
  bevelEnabled: boolean;
  bevelThickness: number;
  bevelSize: number;
  bevelSegments: number;
  curveSegments: number;
  materialType: 'standard' | 'phong' | 'normal' | 'wireframe';
  colorMode: 'svg' | 'custom';
  customColor: string;
  metalness: number;
  roughness: number;
  wireframe: boolean;
  opacity: number;
  transparent: boolean;
  roughnessMap?: boolean;
}

export interface SVGParsingResult {
  group: THREE.Group;
  originalWidth: number;
  originalHeight: number;
  pathsCount: number;
  shapesCount: number;
}

/**
 * Parses an SVG XML string and extrudes it into a 3D Group.
 * Automatically centers and scales the resulting model to fit in a 10x10 units bounding box.
 */
export function convertSvgTo3D(svgString: string, options: ExtrusionOptions): SVGParsingResult {
  const loader = new SVGLoader();
  const svgData = loader.parse(svgString);
  const paths = svgData.paths;

  const group = new THREE.Group();
  group.name = 'svg-model';

  if (!paths || paths.length === 0) {
    return {
      group,
      originalWidth: 0,
      originalHeight: 0,
      pathsCount: 0,
      shapesCount: 0
    };
  }

  // 1. Compute 2D bounding box of all paths in SVG coordinates
  const box = new THREE.Box2();
  const tempBox = new THREE.Box2();
  let shapesCount = 0;

  const pathsAndShapes = paths.map((path: any) => {
    // SVGLoader.createShapes converts a ShapePath to THREE.Shape[]
    const shapes = SVGLoader.createShapes(path);
    shapesCount += shapes.length;
    
    shapes.forEach((shape: THREE.Shape) => {
      tempBox.makeEmpty();
      const pointsObj = shape.extractPoints(options.curveSegments || 12);
      pointsObj.shape.forEach((p: THREE.Vector2) => {
        tempBox.expandByPoint(p);
      });
      pointsObj.holes.forEach((holePoints: THREE.Vector2[]) => {
        holePoints.forEach((p: THREE.Vector2) => {
          tempBox.expandByPoint(p);
        });
      });
      if (!tempBox.isEmpty()) {
        box.union(tempBox);
      }
    });
    
    return { path, shapes };
  });

  const size = new THREE.Vector2();
  box.getSize(size);
  const center = new THREE.Vector2();
  box.getCenter(center);

  const originalWidth = size.x;
  const originalHeight = size.y;

  // If the size is zero or invalid, default to scale=1
  const maxDim = Math.max(size.x, size.y);
  const targetSize = 10; // Fit in 10x10 space
  const scale = maxDim > 0 ? (targetSize / maxDim) : 1;

  // 2. Set up extrusion parameters
  // Since we scale the parent group by `scale`, we divide the target 3D depth and bevel sizes
  // by `scale` so the final rendered model matches the user's settings.
  const rawDepth = options.depth / scale;
  const rawBevelThickness = options.bevelThickness / scale;
  const rawBevelSize = options.bevelSize / scale;

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: rawDepth,
    bevelEnabled: options.bevelEnabled,
    bevelThickness: rawBevelThickness,
    bevelSize: rawBevelSize,
    bevelSegments: options.bevelSegments,
    curveSegments: options.curveSegments,
    steps: 1
  };

  // 3. Extrude shapes and create meshes
  pathsAndShapes.forEach(({ path, shapes }: { path: any; shapes: THREE.Shape[] }) => {
    // Determine color
    let fillColor = new THREE.Color(0xffffff);
    if (options.colorMode === 'custom') {
      fillColor.set(options.customColor);
    } else if (path.color) {
      fillColor.copy(path.color);
    }

    shapes.forEach((shape: THREE.Shape) => {
      const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
      
      // Compute vertex normals for correct lighting
      geometry.computeVertexNormals();

      let material: THREE.Material;

      const baseMaterialOptions: THREE.MeshStandardMaterialParameters & THREE.MeshPhongMaterialParameters = {
        color: fillColor,
        wireframe: options.wireframe || options.materialType === 'wireframe',
        opacity: options.opacity,
        transparent: options.transparent || options.opacity < 1.0,
        side: THREE.DoubleSide // SVG shapes can have self-intersections or complex fills
      };

      if (options.materialType === 'normal') {
        material = new THREE.MeshNormalMaterial({
          wireframe: options.wireframe,
          side: THREE.DoubleSide
        });
      } else if (options.materialType === 'phong') {
        material = new THREE.MeshPhongMaterial({
          ...baseMaterialOptions,
          shininess: 60,
          specular: new THREE.Color(0x333333)
        });
      } else {
        // Default standard PBR material
        material = new THREE.MeshStandardMaterial({
          ...baseMaterialOptions,
          metalness: options.metalness,
          roughness: options.roughness
        });
      }

      const mesh = new THREE.Mesh(geometry, material);
      
      // Enable shadow support
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      
      group.add(mesh);
    });
  });

  // 4. Position, scale and rotate the group to center it and flip Y
  // We flip the Y scale because SVG has Y going down and Three.js has Y going up.
  group.scale.set(scale, -scale, scale);

  // Math check: 
  // group position x is `-center.x * scale` because the center point mapped to world coordinates
  // will be: `pos.x + center.x * scale = -center.x * scale + center.x * scale = 0` (centered!)
  // For Y: `pos.y + center.y * group.scale.y = center.y * scale + center.y * (-scale) = 0` (centered!)
  group.position.x = -center.x * scale;
  group.position.y = center.y * scale;
  
  // Center Z
  group.position.z = -options.depth / 2;

  return {
    group,
    originalWidth,
    originalHeight,
    pathsCount: paths.length,
    shapesCount
  };
}
