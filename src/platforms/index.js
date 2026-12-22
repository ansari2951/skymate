// Cross-platform OS controller selector for SkyMate (Windows + macOS + Linux).

function getPlatformController(platform = process.platform) {
  if (platform === "win32") return require("./windows");
  if (platform === "darwin") return require("./mac");
  return require("./linux");
}

module.exports = { getPlatformController };
