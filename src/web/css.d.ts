// Lets TypeScript accept the imports esbuild resolves: CSS modules as a map of class names, assets as URLs.

declare module "*.module.css" {
	const classes: Record<string, string>;
	export default classes;
}
declare module "*.css";
declare module "*.png" {
	const url: string;
	export default url;
}
declare module "*.wasm" {
	const url: string;
	export default url;
}
