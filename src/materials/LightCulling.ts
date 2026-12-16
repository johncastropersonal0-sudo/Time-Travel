import { ShaderChunk } from 'three';

/**
 * three.js runs the full lighting formula (including lacquer clear-coat and cloth sheen) for every point light on every pixel, even
 * where the light's range has already faded it to nothing. The four lantern lights reach 14 m, so most of the screen paid for them
 * without showing them. Skipping a light whose contribution is exactly zero changes no pixel.
 */
const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const src = ShaderChunk.lights_fragment_begin, at = src.indexOf(call, src.indexOf('getPointLightInfo'));
if (at > 0) ShaderChunk.lights_fragment_begin = src.slice(0, at) + 'if ( directLight.visible ) ' + src.slice(at);
else console.warn('LightCulling: three.js light chunk changed, lamps are not culled');
