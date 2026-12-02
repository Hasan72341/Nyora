// Catalogue rows and their image CDNs can change without a new app binary.
exports.android = function android(manifest) {
  manifest.manifest.application[0].$['android:networkSecurityConfig'] = '@xml/nyora_source_network';
};

exports.ios = function ios(plist) {
  const ats = (plist.NSAppTransportSecurity ??= {});
  // On iOS 10+, the presence of any of these keys overrides NSAllowsArbitraryLoads.
  delete ats.NSAllowsLocalNetworking;
  delete ats.NSAllowsArbitraryLoadsForMedia;
  delete ats.NSAllowsArbitraryLoadsInWebContent;
  ats.NSAllowsArbitraryLoads = true;
};
