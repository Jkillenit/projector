// The person who walks the route (CC0 "Animated Human" by Quaternius, see assets/walker-LICENSE.txt). Needs WebGL.
// Both files are inlined as data URLs, so nothing is fetched from disk: Electron's file:// pages cannot fetch() files.
import model from "./assets/walker.glb?inline";
import skin from "./assets/walker-skin.png?inline";

/** Meters one second of the Walk clip covers, measured by eye. timeScale = speed / this keeps the feet from sliding. */
export const WALK_CLIP_SPEED = 1.4;
const FADE = 0.25; // seconds to blend between standing and walking

/**
 * Loads the person: { object, walk(on), update(dt, speed), dispose() }. object is 1.75 m tall, feet at y = 0,
 * facing +x at rotation 0, so object.rotation.y = -heading faces it along poseAt's heading. Rejects if the model fails.
 */
export async function loadWalker({ THREE, GLTFLoader }) {
  const gltf = await new GLTFLoader().loadAsync(model);
  const map = await new THREE.TextureLoader().loadAsync(skin);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter; // the skin is a few color swatches
  const material = new THREE.MeshLambertMaterial({ map });

  const body = gltf.scene;
  body.rotation.y = Math.PI / 2; // the model faces +z
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.material = material;
    o.castShadow = true;
    o.frustumCulled = false; // a skinned mesh's box is its rest pose, so it can be culled while still on screen
  });
  const object = new THREE.Group();
  object.add(body);

  const mixer = new THREE.AnimationMixer(body);
  const action = (name) => mixer.clipAction(gltf.animations.find((a) => a.name === name)).play();
  const [idle, walking] = [action("Idle"), action("Walk")];
  let weight = 0; // how much of Walk is showing
  let want = 0;
  const mix = () => {
    walking.setEffectiveWeight(weight);
    idle.setEffectiveWeight(1 - weight);
  };
  mix();

  return {
    object,
    walk(on) {
      want = on ? 1 : 0;
    },
    update(dt, speed = WALK_CLIP_SPEED) {
      weight += Math.sign(want - weight) * Math.min(Math.abs(want - weight), dt / FADE);
      mix();
      walking.timeScale = speed / WALK_CLIP_SPEED;
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      body.traverse((o) => o.geometry?.dispose());
      material.dispose();
      map.dispose();
    },
  };
}
