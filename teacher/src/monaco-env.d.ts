// Vite's `?worker` suffix and the Java grammar module of monaco-editor have no types of their own.
declare module 'monaco-editor/editor/editor.worker?worker' {
	const WorkerFactory: new () => Worker;
	export default WorkerFactory;
}
declare module 'monaco-editor/languages/definitions/java/java' {
	import type * as Monaco from 'monaco-editor/editor/editor.api';
	export const conf: Monaco.languages.LanguageConfiguration;
	export const language: Monaco.languages.IMonarchLanguage;
}
// The prebuilt browser bundle of mammoth (see word_import.ts) has the same API as the package entry.
declare module 'mammoth/mammoth.browser.min.js' {
	import mammoth from 'mammoth';
	export default mammoth;
}
