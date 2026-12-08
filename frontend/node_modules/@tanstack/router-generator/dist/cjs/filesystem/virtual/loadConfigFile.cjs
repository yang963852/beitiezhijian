let jiti = require("jiti");
// src/filesystem/virtual/loadConfigFile.ts
async function loadConfigFile(filePath) {
	return await (0, jiti.createJiti)(filePath, {
		interopDefault: false,
		tsconfigPaths: true
	}).import(filePath);
}
exports.loadConfigFile = loadConfigFile;

//# sourceMappingURL=loadConfigFile.cjs.map