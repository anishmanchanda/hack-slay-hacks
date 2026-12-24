// Optional independent benchmark. Only the npm packages in .cache/qwen are needed.
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { getLlama, LlamaCompletion, LlamaText, SpecialTokensText } from "../.cache/qwen/node_modules/node-llama-cpp/dist/index.js";

const root = ".cache/qwen", pkg = root + "/node_modules/";
const { model: manifest } = JSON.parse(readFileSync(pkg + "tripilot-model-qwen/provenance.json"));
const modelPath = resolve(root, "qwen.gguf");
const sha = createHash("sha256");
writeFileSync(modelPath, "");
for (const part of manifest.parts) {
  const bytes = readFileSync(pkg + part.npmPackage + "/artifacts/" + part.name);
  sha.update(bytes);
  appendFileSync(modelPath, bytes);
}
if (sha.digest("hex") !== "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a")
  throw Error("Unexpected model file");

const llama = await getLlama({build: "never", gpu: "auto", skipDownload: true});
const model = await llama.loadModel({ modelPath, gpuLayers: 0 });
const context = await model.createContext({contextSize: 512, threads: 4});
const completion = new LlamaCompletion({contextSequence: context.getSequence()});
const sentences = readFileSync("data/sentences.txt","utf8").trim().split("\n");
const start = Date.now();
const output = root + "/zh.txt";
writeFileSync(output, "");
for (const [index, sentence] of sentences.entries()) {
  const prompt = LlamaText(new SpecialTokensText("<|im_start|>system\nTranslate the English medicine instruction into Simplified Chinese. Preserve all details. Output only the translation on one line.<|im_end|>\n<|im_start|>user\n"),
    sentence, new SpecialTokensText("<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"));
  const answer = (await completion.generateCompletion(prompt, {temperature: 0, maxTokens: 96})).trim().replace(/\s*\n\s*/g, " ");
  if (!answer) throw Error("Blank output at line " + (index + 1));
  appendFileSync(output, answer + "\n");
  console.log(index + 1, Math.round((Date.now()-start)/1000), answer);
}
await llama.dispose();
