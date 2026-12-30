export const LOCAL_READ_PROFILE = Object.freeze({
	profileId: "nexgen-web-read-0.1.0",
	protocol: "a2ui",
	protocolVersion: "1.0",
	catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
	themeId: "nexgen-basic",
	themeVersion: "0.1.0",
});
export const EVENT_BYTES = 32768;
export const SURFACE_BYTES = 4194304;
export const EVENT_RESPONSE_BYTES = EVENT_BYTES + SURFACE_BYTES;
export const isOpaqueId = (value: unknown): value is string =>
	typeof value === "string" && /^[A-Za-z0-9_-]{22,128}(?![\s\S])/.test(value);
