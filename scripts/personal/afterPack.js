// electron-builder afterPack hook for electron-builder.personal.json: runs the
// upstream hook, then strips extended attributes from the packed app. Files
// copied from a checkout inside iCloud Drive carry Finder and File Provider
// metadata, which codesign rejects ("resource fork, Finder information, or
// similar detritus not allowed").
const { execFileSync } = require("child_process");
const path = require("path");
const upstreamAfterPack = require("../afterPack");

exports.default = async function (context) {
  await upstreamAfterPack.default(context);
  if (context.electronPlatformName !== "darwin") return;
  const appPath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync("xattr", ["-cr", appPath]);
  console.log(`  afterPack: cleared extended attributes from ${path.basename(appPath)}`);
};
