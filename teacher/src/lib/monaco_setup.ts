// Monaco for the exercise editor (M21 / T102). Loaded only by the editor route (dynamic import in CodeEditor.svelte),
// so the other pages do not pay for it. Java only: the core editor plus the few opt-in features a code editor needs.
import * as monaco from 'monaco-editor/editor/editor.api';
// editor.api is the bare core; these are opt-in (Ctrl+/ comment, read-only message, line moves, word-wise movement).
import 'monaco-editor/editor/contrib/comment/browser/comment';
import 'monaco-editor/editor/contrib/message/browser/messageController';
import 'monaco-editor/editor/contrib/readOnlyMessage/browser/contribution';
import 'monaco-editor/editor/contrib/linesOperations/browser/linesOperations';
import 'monaco-editor/editor/contrib/wordOperations/browser/wordOperations';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { conf, language } from 'monaco-editor/languages/definitions/java/java';

// Vite bundles workers itself (`?worker`): only the core editor worker is needed, there is no language service.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

monaco.languages.register({ id: 'java', extensions: ['.java'], aliases: ['Java'] });
monaco.languages.setLanguageConfiguration('java', conf);
monaco.languages.setMonarchTokensProvider('java', language);

export const CODE_FONT_FAMILY = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace";

// Same colours as the app's editor (light theme); the teacher web has no dark mode.
monaco.editor.defineTheme('jide-teacher', {
	base: 'vs',
	inherit: true,
	rules: [
		{ token: '', foreground: '1c2024' },
		{ token: 'identifier', foreground: '1c2024' },
		{ token: 'keyword', foreground: '8e4ec6' },
		{ token: 'delimiter', foreground: '1c2024' },
		{ token: 'string', foreground: '18794e' },
		{ token: 'number', foreground: 'ab6400' },
		{ token: 'comment', foreground: '80838d', fontStyle: 'italic' }
	],
	colors: {
		'editor.background': '#ffffff',
		'editor.foreground': '#1c2024',
		'editorLineNumber.foreground': '#b0b4ba',
		'editorLineNumber.activeForeground': '#1c2024',
		'editor.lineHighlightBackground': '#00000000',
		'editor.lineHighlightBorder': '#00000000'
	}
});

/** Resolves once the editor font is loaded (Monaco measures it when the editor is created). */
export const codeFontReady: Promise<void> = Promise.all([
	document.fonts.load('400 13px "JetBrains Mono Variable"'),
	document.fonts.load('600 13px "JetBrains Mono Variable"')
]).then(
	() => undefined,
	() => undefined
);

export { monaco };
