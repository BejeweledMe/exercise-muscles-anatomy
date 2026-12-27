import {readFileSync} from "node:fs";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {Model} from "../src/model.ts";

/** The renderer replaces the embedded palette. Only its pixel dimensions are needed in Node. */
export async function loadModel(){
    globalThis.self = globalThis;
    globalThis.createImageBitmap = async () => ({width:2048,height:8});
    const file = readFileSync("dist/figure.glb");
    const glb = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),"");
    const original = GLTFLoader.prototype.loadAsync;
    GLTFLoader.prototype.loadAsync = async () => glb;
    const model = new Model();
    try {await model.load()} finally {GLTFLoader.prototype.loadAsync=original}
    return model;
}
