import { createJiti } from "jiti";
// src/filesystem/virtual/loadConfigFile.ts
async function loadConfigFile(filePath) {
	return await createJiti(filePath, {
		interopDefault: false,
		tsconfigPaths: true
	}).import(filePath);
}
export { loadConfigFile };

//# sourceMappingURL=loadConfigFile.js.map