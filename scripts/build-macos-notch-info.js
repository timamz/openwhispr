#!/usr/bin/env node

const { buildMacosSwiftBinary } = require("./lib/build-macos-swift-binary");

buildMacosSwiftBinary({
  label: "notch-info",
  sourceName: "macos-notch-info.swift",
  binaryName: "macos-notch-info",
  frameworks: ["AppKit", "Foundation"],
});
