const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withAppBuildGradle,
} = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const namespace = "com.thedamod.avenire.essentialkey";
const generatePolicy = require("../native/essential-key/generate-policy.cjs");
const generateDesign = require("../native/essential-key/generate-design.cjs");

const named = (name) => ({ $: { "android:name": name } });
const component = (name, exported) => ({
  "android:name": `${namespace}.${name}`,
  "android:enabled": "@bool/ava_supported",
  "android:exported": String(exported),
});
const service = (name, permission, label) => ({
  $: {
    ...component(name, true),
    ...(label && { "android:label": label }),
    "android:permission": `android.permission.${permission}`,
  },
});
const activity = (name, label, theme) => ({
  ...component(name, true),
  "android:label": label,
  "android:theme": `@android:style/Theme.${theme}`,
  "android:excludeFromRecents": "true",
  "android:taskAffinity": "",
});
const intent = (actions, category = "DEFAULT") => ({
  action: actions.map((action) => named(`android.intent.action.${action}`)),
  category: [named(`android.intent.category.${category}`)],
});
const registration = (action, name, resource) => ({
  "intent-filter": [{ action: [named(action)] }],
  "meta-data": [{ $: { "android:name": name, "android:resource": `@xml/${resource}` } }],
});

function registerComponents(app, key, enabled, entries, legacy = []) {
  const owned = new Set([...entries.map((entry) => entry.$["android:name"]), ...legacy]);
  app[key] = (app[key] ?? []).filter((entry) => !owned.has(entry.$["android:name"]));
  if (enabled) app[key].push(...entries);
}

module.exports = function withEssentialKey(config, { enabled = false } = {}) {
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const app = manifest.application[0];
    registerComponents(app, "service", enabled, [
      {
        ...service("AvaAssistService", "BIND_VOICE_INTERACTION", "Ava"),
        ...registration(
          "android.service.voice.VoiceInteractionService",
          "android.voice_interaction",
          "ava_assist",
        ),
      },
      service("AvaAssistSessionService", "BIND_VOICE_INTERACTION"),
      {
        ...service("AvaAssistRecognitionService", "BIND_SPEECH_RECOGNITION_SERVICE"),
        ...registration(
          "android.speech.RecognitionService",
          "android.speech",
          "ava_assist_recognizer",
        ),
      },
      service("CaptureJobService", "BIND_JOB_SERVICE"),
      { $: component("AvaTaskService", false) },
      {
        ...service("EssentialKeyService", "BIND_ACCESSIBILITY_SERVICE", "Avenire Ava"),
        ...registration(
          "android.accessibilityservice.AccessibilityService",
          "android.accessibilityservice",
          "essential_key_service",
        ),
      },
    ]);
    const assist = intent(["ASSIST"]);
    assist.action.push(named("com.thedamod.avenire.OPEN_AVA"));
    registerComponents(
      app,
      "activity",
      enabled,
      [
        {
          $: activity("CaptureShareActivity", "Avenire", "Translucent.NoTitleBar"),
          "intent-filter": [
            {
              ...intent(["SEND", "SEND_MULTIPLE"]),
              data: [
                "application/pdf",
                "image/*",
                "audio/*",
                "video/*",
                "text/*",
                "application/msword",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              ].map((type) => ({ $: { "android:mimeType": type } })),
            },
          ],
        },
        {
          $: { ...activity("AvaEntryActivity", "Ava", "NoDisplay"), "android:noHistory": "true" },
          "intent-filter": [assist],
        },
      ],
      [`${namespace}.KeyInputActivity`, `${namespace}.AvaActivity`],
    );
    registerComponents(app, "receiver", enabled, [
      {
        $: { ...component("AvaWidget", false), "android:label": "Ask Ava" },
        ...registration(
          "android.appwidget.action.APPWIDGET_UPDATE",
          "android.appwidget.provider",
          "ava_widget_info",
        ),
      },
    ]);
    const queries = (manifest.queries ??= []);
    if (!enabled) return config;
    // Only web handlers and launchable apps need to be visible.
    for (const filter of [
      { ...intent(["VIEW"], "BROWSABLE"), data: [{ $: { "android:scheme": "https" } }] },
      intent(["MAIN"], "HOME"),
      intent(["MAIN"], "LAUNCHER"),
    ]) {
      const query = { intent: [filter] };
      if (!queries.some((entry) => JSON.stringify(entry) === JSON.stringify(query)))
        queries.push(query);
    }
    const permissions = (manifest["uses-permission"] ??= []);
    for (const permission of ["WAKE_LOCK", "RECEIVE_BOOT_COMPLETED", "ACCESS_NETWORK_STATE"]) {
      const name = `android.permission.${permission}`;
      if (!permissions.some((entry) => entry.$["android:name"] === name))
        permissions.push(named(name));
    }
    return config;
  });
  config = withMainApplication(config, (config) => {
    const start = "// avenire-essential-key:start";
    const end = "// avenire-essential-key:end";
    let code = config.modResults.contents.replace(
      /\s*\/\/ avenire-essential-key:start[\s\S]*?\/\/ avenire-essential-key:end/g,
      "",
    );
    if (enabled) {
      const kotlin = /PackageList\(this\)\.packages\.apply\s*\{/;
      const java = /List<ReactPackage> packages = new PackageList\(this\)\.getPackages\(\);/;
      if (kotlin.test(code))
        code = code.replace(
          kotlin,
          (match) =>
            `${match}\n          ${start}\n          add(${namespace}.AvenireScreenPackage())\n          ${end}`,
        );
      else if (java.test(code))
        code = code.replace(
          java,
          (match) =>
            `${match}\n        ${start}\n        packages.add(new ${namespace}.AvenireScreenPackage());\n        ${end}`,
        );
      else
        throw new Error(
          "Cannot register Avenire screen bridge in MainApplication. Use the standard Expo package list.",
        );
    }
    config.modResults.contents = code;
    return config;
  });
  config = withAppBuildGradle(config, (config) => {
    let code = config.modResults.contents.replace(
      /\n?\/\/ avenire-markdown:start[\s\S]*?\/\/ avenire-markdown:end\n?/g,
      "",
    );
    if (enabled)
      code +=
        '\n// avenire-markdown:start\ndependencies {\n    implementation("io.noties.markwon:core:4.6.2")\n}\n// avenire-markdown:end\n';
    config.modResults.contents = code;
    return config;
  });
  return withDangerousMod(config, [
    "android",
    async (config) => {
      const source = path.join(config.modRequest.projectRoot, "native/essential-key");
      const main = path.join(config.modRequest.platformProjectRoot, "app/src/main");
      // Clean owned files when switching the flag off, including incremental prebuilds.
      const java = path.join(main, "java/com/thedamod/avenire/essentialkey");
      const resources = [
        "xml/essential_key_service.xml",
        "xml/ava_assist.xml",
        "xml/ava_assist_recognizer.xml",
        "values/essential_key_strings.xml",
        "values/essential_key_styles.xml",
        "raw/essential_key_keep.xml",
        "values/essential_key_tokens.xml",
        "font/avenire_geist.ttf",
        "font/avenire_geist_mono.ttf",
        "xml/ava_widget_info.xml",
        "layout/ava_widget.xml",
        "values/ava_supported.xml",
        "values-v31/ava_supported.xml",
      ];
      await fs.rm(java, { recursive: true, force: true });
      await Promise.all(
        resources.map((resource) => fs.rm(path.join(main, "res", resource), { force: true })),
      );
      if (enabled) {
        await fs.cp(path.join(source, "src"), path.join(main, "java"), { recursive: true });
        await Promise.all(
          resources
            .filter((resource) => !resource.includes("font/") && !resource.includes("tokens"))
            .map(async (resource) => {
              await fs.mkdir(path.dirname(path.join(main, "res", resource)), { recursive: true });
              await fs.copyFile(
                path.join(source, "res", resource),
                path.join(main, "res", resource),
              );
            }),
        );
        await generatePolicy(java);
        await generateDesign(config.modRequest.projectRoot, path.join(main, "res"));
      }
      return config;
    },
  ]);
};
