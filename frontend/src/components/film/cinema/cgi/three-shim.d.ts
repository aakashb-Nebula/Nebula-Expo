// three.js ships without TypeScript types and @types/three is not installed (no new packages). The CGI layer is
// typed loosely at this boundary; everything else in the film stays strictly typed.
declare module 'three';
declare module 'three/examples/jsm/environments/RoomEnvironment.js';
declare module 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
declare module 'three/examples/jsm/utils/BufferGeometryUtils.js';
