// What the editor can do, each with its id and its keys, as CodeMirror binds
// them by default, with find and replace on top. The keyboard shortcuts
// (shortcuts.ts) and the toolbar of a phone or a tablet (toolbar-keys.ts) both
// take their commands from here. Nothing here knows Obsidian, so the tests run
// with Node.js alone.
import type { EditorView } from '@codemirror/view';
import {
	addCursorAbove,
	addCursorBelow,
	copyLineDown,
	copyLineUp,
	cursorCharLeft,
	cursorCharRight,
	cursorDocEnd,
	cursorDocStart,
	cursorGroupLeft,
	cursorGroupRight,
	cursorLineBoundaryBackward,
	cursorLineBoundaryForward,
	cursorLineBoundaryLeft,
	cursorLineBoundaryRight,
	cursorLineDown,
	cursorLineEnd,
	cursorLineStart,
	cursorLineUp,
	cursorMatchingBracket,
	cursorPageDown,
	cursorPageUp,
	cursorSyntaxLeft,
	cursorSyntaxRight,
	deleteCharBackward,
	deleteCharForward,
	deleteGroupBackward,
	deleteGroupForward,
	deleteLine,
	deleteLineBoundaryBackward,
	deleteLineBoundaryForward,
	deleteToLineEnd,
	indentSelection,
	insertBlankLine,
	insertNewlineAndIndent,
	moveLineDown,
	moveLineUp,
	redo,
	redoSelection,
	selectAll,
	selectCharLeft,
	selectCharRight,
	selectDocEnd,
	selectDocStart,
	selectGroupLeft,
	selectGroupRight,
	selectLine,
	selectLineBoundaryBackward,
	selectLineBoundaryForward,
	selectLineBoundaryLeft,
	selectLineBoundaryRight,
	selectLineDown,
	selectLineEnd,
	selectLineStart,
	selectLineUp,
	selectPageDown,
	selectPageUp,
	selectParentSyntax,
	selectSyntaxLeft,
	selectSyntaxRight,
	simplifySelection,
	splitLine,
	toggleBlockComment,
	toggleComment,
	toggleTabFocusMode,
	transposeChars,
	undo,
	undoSelection,
} from '@codemirror/commands';
import { foldAll, foldCode, unfoldAll, unfoldCode } from '@codemirror/language';
import {
	closeSearchPanel,
	findNext,
	findPrevious,
	gotoLine,
	openSearchPanel,
	selectNextOccurrence,
	selectSelectionMatches,
} from '@codemirror/search';
import { acceptCompletion, closeCompletion, deleteBracketPair, moveCompletionSelection, startCompletion } from '@codemirror/autocomplete';
import { ask, joinLines, nextSymbol, previousSymbol, selectSymbol } from './ide.ts';
import { indentLess, indentMore } from './indent.ts';

/** Where a command shows in the settings, in this order. */
export const GROUPS = ['Code', 'Terminal', 'Find and replace', 'Edit', 'Lines', 'Delete', 'Move the cursor', 'Select', 'Undo', 'Fold', 'Suggestions'] as const;

export interface EditorCommand {
	name: string;
	group: typeof GROUPS[number];
	run: (view: EditorView) => boolean;
	// Its keys, in CodeMirror's notation (Mod: Cmd on a Mac and an iPad, Ctrl
	// elsewhere), and on a Mac and an iPad the ones of `mac` in their place.
	keys?: string[];
	mac?: string[];
	// Also in the find and replace bar.
	inSearch?: boolean;
	// Only while code folding is on.
	folding?: boolean;
	// Its keys do nothing else even when the command finds nothing to do, as
	// the undo of the browser would otherwise undo what CodeMirror did.
	stopsKey?: boolean;
	// Only on a computer.
	computer?: boolean;
	// Offered for the toolbar of a phone or a tablet: its icon (Lucide).
	icon?: string;
	// On the toolbar, runs again and again while held, as an arrow key.
	repeats?: boolean;
}

// The field of the find and replace bar that replace puts the cursor in (search-panel.ts).
export const REPLACE_FIELD = 'replace-field';

/** Opens the find and replace bar with the cursor in its replace field. */
export function openReplacePanel(view: EditorView): boolean {
	openSearchPanel(view);
	const field = view.dom.querySelector<HTMLInputElement>(`[${REPLACE_FIELD}]`);
	field?.focus();
	field?.select();
	return true;
}

/**
 * By id. An id stays as it is: the settings of people hold it. Where two
 * commands have one key, the first that finds something to do takes it, so
 * the order counts: the one of CodeMirror's keymaps.
 */
export const COMMANDS = new Map<string, EditorCommand>([
	// While suggestions are shown, before the keys that move the cursor
	// (extensions.ts puts them before all else, as autocompletion does).
	['complete', { name: 'Show suggestions', group: 'Suggestions', run: startCompletion, keys: ['Ctrl-Space'], mac: ['Ctrl-Space', 'Alt-`', 'Alt-i'] }],
	['complete-accept', { name: 'Accept the suggestion', group: 'Suggestions', run: acceptCompletion, keys: ['Enter'] }],
	['complete-next', { name: 'Next suggestion', group: 'Suggestions', run: moveCompletionSelection(true), keys: ['ArrowDown'] }],
	['complete-previous', { name: 'Previous suggestion', group: 'Suggestions', run: moveCompletionSelection(false), keys: ['ArrowUp'] }],
	['complete-page-down', { name: 'Suggestions a page down', group: 'Suggestions', run: moveCompletionSelection(true, 'page'), keys: ['PageDown'] }],
	['complete-page-up', { name: 'Suggestions a page up', group: 'Suggestions', run: moveCompletionSelection(false, 'page'), keys: ['PageUp'] }],
	['complete-close', { name: 'Close the suggestions', group: 'Suggestions', run: closeCompletion, keys: ['Escape'] }],
	// Before the Backspace that deletes one character.
	['delete-bracket-pair', { name: 'Delete a bracket pair', group: 'Delete', run: deleteBracketPair, keys: ['Backspace'] }],

	['syntax-left', { name: 'Syntax element left', group: 'Move the cursor', run: cursorSyntaxLeft, keys: ['Alt-ArrowLeft'], mac: ['Ctrl-ArrowLeft'] }],
	['select-syntax-left', { name: 'Select syntax element left', group: 'Select', run: selectSyntaxLeft, keys: ['Shift-Alt-ArrowLeft'], mac: ['Shift-Ctrl-ArrowLeft'] }],
	['syntax-right', { name: 'Syntax element right', group: 'Move the cursor', run: cursorSyntaxRight, keys: ['Alt-ArrowRight'], mac: ['Ctrl-ArrowRight'] }],
	['select-syntax-right', { name: 'Select syntax element right', group: 'Select', run: selectSyntaxRight, keys: ['Shift-Alt-ArrowRight'], mac: ['Shift-Ctrl-ArrowRight'] }],
	['move-line-up', { name: 'Move line up', group: 'Lines', run: moveLineUp, keys: ['Alt-ArrowUp'], icon: 'move-up', repeats: true }],
	['duplicate-line-up', { name: 'Duplicate line up', group: 'Lines', run: copyLineUp, keys: ['Shift-Alt-ArrowUp'] }],
	['move-line-down', { name: 'Move line down', group: 'Lines', run: moveLineDown, keys: ['Alt-ArrowDown'], icon: 'move-down', repeats: true }],
	['duplicate-line', { name: 'Duplicate line', group: 'Lines', run: copyLineDown, keys: ['Shift-Alt-ArrowDown'], icon: 'copy-plus' }],
	['add-cursor-above', { name: 'Add a cursor above', group: 'Select', run: addCursorAbove, keys: ['Mod-Alt-ArrowUp'] }],
	['add-cursor-below', { name: 'Add a cursor below', group: 'Select', run: addCursorBelow, keys: ['Mod-Alt-ArrowDown'] }],
	// Before the Escape that closes the find and replace bar.
	['simplify-selection', { name: 'Keep only the main selection', group: 'Select', run: simplifySelection, keys: ['Escape'] }],
	['insert-blank-line', { name: 'Insert a blank line below', group: 'Edit', run: insertBlankLine, keys: ['Mod-Enter'] }],
	['select-line', { name: 'Select line', group: 'Lines', run: selectLine, keys: ['Alt-l'], mac: ['Ctrl-l'], icon: 'text-select' }],
	['select-parent-syntax', { name: 'Select the enclosing syntax element', group: 'Select', run: selectParentSyntax, keys: ['Mod-i'], stopsKey: true }],
	// Tab and Shift+Tab are ours: CodeMirror's indent by the indent unit of
	// another copy of @codemirror/language (indent.ts).
	['indent', { name: 'Indent', group: 'Edit', run: indentMore, keys: ['Tab', 'Mod-]'], icon: 'indent-increase' }],
	['unindent', { name: 'Unindent', group: 'Edit', run: indentLess, keys: ['Shift-Tab', 'Mod-['], icon: 'indent-decrease' }],
	['indent-selection', { name: 'Reindent the selection', group: 'Edit', run: indentSelection, keys: ['Mod-Alt-\\'] }],
	['delete-line', { name: 'Delete line', group: 'Lines', run: deleteLine, keys: ['Shift-Mod-k'], icon: 'trash-2' }],
	['matching-bracket', { name: 'Matching bracket', group: 'Move the cursor', run: cursorMatchingBracket, keys: ['Shift-Mod-\\'] }],
	['comment', { name: 'Toggle comment', group: 'Edit', run: toggleComment, keys: ['Mod-/'], icon: 'message-square-code' }],
	['block-comment', { name: 'Toggle block comment', group: 'Edit', run: toggleBlockComment, keys: ['Shift-Alt-a'] }],
	['tab-focus-mode', { name: 'Toggle Tab moving the focus', group: 'Edit', run: toggleTabFocusMode, keys: ['Ctrl-m'], mac: ['Shift-Alt-m'] }],
	['left', { name: 'Left', group: 'Move the cursor', run: cursorCharLeft, keys: ['ArrowLeft'], mac: ['ArrowLeft', 'Ctrl-b'], stopsKey: true, icon: 'arrow-left', repeats: true }],
	['select-left', { name: 'Select left', group: 'Select', run: selectCharLeft, keys: ['Shift-ArrowLeft'], mac: ['Shift-ArrowLeft', 'Shift-Ctrl-b'], stopsKey: true }],
	['word-left', { name: 'Word left', group: 'Move the cursor', run: cursorGroupLeft, keys: ['Mod-ArrowLeft'], mac: ['Alt-ArrowLeft'], stopsKey: true, icon: 'chevrons-left', repeats: true }],
	['select-word-left', { name: 'Select word left', group: 'Select', run: selectGroupLeft, keys: ['Shift-Mod-ArrowLeft'], mac: ['Shift-Alt-ArrowLeft'], stopsKey: true }],
	['line-left', { name: 'Line boundary left', group: 'Move the cursor', run: cursorLineBoundaryLeft, mac: ['Mod-ArrowLeft'], stopsKey: true }],
	['select-line-left', { name: 'Select to line boundary left', group: 'Select', run: selectLineBoundaryLeft, mac: ['Shift-Mod-ArrowLeft'], stopsKey: true }],
	['right', { name: 'Right', group: 'Move the cursor', run: cursorCharRight, keys: ['ArrowRight'], mac: ['ArrowRight', 'Ctrl-f'], stopsKey: true, icon: 'arrow-right', repeats: true }],
	['select-right', { name: 'Select right', group: 'Select', run: selectCharRight, keys: ['Shift-ArrowRight'], mac: ['Shift-ArrowRight', 'Shift-Ctrl-f'], stopsKey: true }],
	['word-right', { name: 'Word right', group: 'Move the cursor', run: cursorGroupRight, keys: ['Mod-ArrowRight'], mac: ['Alt-ArrowRight'], stopsKey: true, icon: 'chevrons-right', repeats: true }],
	['select-word-right', { name: 'Select word right', group: 'Select', run: selectGroupRight, keys: ['Shift-Mod-ArrowRight'], mac: ['Shift-Alt-ArrowRight'], stopsKey: true }],
	['line-right', { name: 'Line boundary right', group: 'Move the cursor', run: cursorLineBoundaryRight, mac: ['Mod-ArrowRight'], stopsKey: true }],
	['select-line-right', { name: 'Select to line boundary right', group: 'Select', run: selectLineBoundaryRight, mac: ['Shift-Mod-ArrowRight'], stopsKey: true }],
	['up', { name: 'Up', group: 'Move the cursor', run: cursorLineUp, keys: ['ArrowUp'], mac: ['ArrowUp', 'Ctrl-p'], stopsKey: true, icon: 'arrow-up', repeats: true }],
	['select-up', { name: 'Select up', group: 'Select', run: selectLineUp, keys: ['Shift-ArrowUp'], mac: ['Shift-ArrowUp', 'Shift-Ctrl-p'], stopsKey: true }],
	['down', { name: 'Down', group: 'Move the cursor', run: cursorLineDown, keys: ['ArrowDown'], mac: ['ArrowDown', 'Ctrl-n'], stopsKey: true, icon: 'arrow-down', repeats: true }],
	['select-down', { name: 'Select down', group: 'Select', run: selectLineDown, keys: ['Shift-ArrowDown'], mac: ['Shift-ArrowDown', 'Shift-Ctrl-n'], stopsKey: true }],
	['page-up', { name: 'Page up', group: 'Move the cursor', run: cursorPageUp, keys: ['PageUp'], mac: ['PageUp', 'Ctrl-ArrowUp'] }],
	['select-page-up', { name: 'Select a page up', group: 'Select', run: selectPageUp, keys: ['Shift-PageUp'], mac: ['Shift-PageUp', 'Shift-Ctrl-ArrowUp'] }],
	['page-down', { name: 'Page down', group: 'Move the cursor', run: cursorPageDown, keys: ['PageDown'], mac: ['PageDown', 'Ctrl-ArrowDown', 'Ctrl-v'] }],
	['select-page-down', { name: 'Select a page down', group: 'Select', run: selectPageDown, keys: ['Shift-PageDown'], mac: ['Shift-PageDown', 'Shift-Ctrl-ArrowDown'] }],
	['line-home', { name: 'Start of the indentation, then of the line', group: 'Move the cursor', run: cursorLineBoundaryBackward, keys: ['Home'], stopsKey: true }],
	['select-line-home', { name: 'Select to the start of the indentation, then of the line', group: 'Select', run: selectLineBoundaryBackward, keys: ['Shift-Home'], stopsKey: true }],
	['line-home-end', { name: 'End of the line as wrapped', group: 'Move the cursor', run: cursorLineBoundaryForward, keys: ['End'], stopsKey: true }],
	['select-line-home-end', { name: 'Select to the end of the line as wrapped', group: 'Select', run: selectLineBoundaryForward, keys: ['Shift-End'], stopsKey: true }],
	['line-start', { name: 'Start of line', group: 'Move the cursor', run: cursorLineStart, mac: ['Ctrl-a'], icon: 'arrow-left-to-line' }],
	['select-line-start', { name: 'Select to start of line', group: 'Select', run: selectLineStart, mac: ['Shift-Ctrl-a'] }],
	['line-end', { name: 'End of line', group: 'Move the cursor', run: cursorLineEnd, mac: ['Ctrl-e'], icon: 'arrow-right-to-line' }],
	['select-line-end', { name: 'Select to end of line', group: 'Select', run: selectLineEnd, mac: ['Shift-Ctrl-e'] }],
	['file-start', { name: 'Start of file', group: 'Move the cursor', run: cursorDocStart, keys: ['Mod-Home'], mac: ['Mod-ArrowUp', 'Mod-Home'], icon: 'arrow-up-to-line' }],
	['select-file-start', { name: 'Select to start of file', group: 'Select', run: selectDocStart, keys: ['Shift-Mod-Home'], mac: ['Shift-Mod-ArrowUp', 'Shift-Mod-Home'] }],
	['file-end', { name: 'End of file', group: 'Move the cursor', run: cursorDocEnd, keys: ['Mod-End'], mac: ['Mod-ArrowDown', 'Mod-End'], icon: 'arrow-down-to-line' }],
	['select-file-end', { name: 'Select to end of file', group: 'Select', run: selectDocEnd, keys: ['Shift-Mod-End'], mac: ['Shift-Mod-ArrowDown', 'Shift-Mod-End'] }],
	['newline', { name: 'New line', group: 'Edit', run: insertNewlineAndIndent, keys: ['Enter', 'Shift-Enter'] }],
	['select-all', { name: 'Select all', group: 'Select', run: selectAll, keys: ['Mod-a'], icon: 'box-select' }],
	['delete-left', { name: 'Delete left', group: 'Delete', run: deleteCharBackward, keys: ['Backspace', 'Shift-Backspace'], mac: ['Backspace', 'Shift-Backspace', 'Ctrl-h'], stopsKey: true }],
	['delete-right', { name: 'Delete right', group: 'Delete', run: deleteCharForward, keys: ['Delete'], mac: ['Delete', 'Ctrl-d'], stopsKey: true }],
	['delete-word-left', { name: 'Delete word left', group: 'Delete', run: deleteGroupBackward, keys: ['Mod-Backspace'], mac: ['Alt-Backspace', 'Ctrl-Alt-h'], stopsKey: true }],
	['delete-word-right', { name: 'Delete word right', group: 'Delete', run: deleteGroupForward, keys: ['Mod-Delete'], mac: ['Alt-Delete'], stopsKey: true }],
	['delete-to-line-start', { name: 'Delete to line boundary left', group: 'Delete', run: deleteLineBoundaryBackward, mac: ['Mod-Backspace'], stopsKey: true }],
	['delete-to-line-end', { name: 'Delete to line boundary right', group: 'Delete', run: deleteLineBoundaryForward, mac: ['Mod-Delete'], stopsKey: true }],
	['delete-rest-of-line', { name: 'Delete the rest of the line, or the line break', group: 'Delete', run: deleteToLineEnd, mac: ['Ctrl-k'] }],
	['split-line', { name: 'Split the line at the cursor', group: 'Edit', run: splitLine, mac: ['Ctrl-o'] }],
	['transpose', { name: 'Swap the characters around the cursor', group: 'Edit', run: transposeChars, mac: ['Ctrl-t'] }],

	['search', { name: 'Find', group: 'Find and replace', run: openSearchPanel, keys: ['Mod-f'], inSearch: true, icon: 'search' }],
	['replace', { name: 'Replace', group: 'Find and replace', run: openReplacePanel, keys: ['Mod-r'], inSearch: true, icon: 'replace' }],
	['next-match', { name: 'Next match', group: 'Find and replace', run: findNext, keys: ['F3', 'Mod-g'], inSearch: true, stopsKey: true, icon: 'chevron-down' }],
	['previous-match', { name: 'Previous match', group: 'Find and replace', run: findPrevious, keys: ['Shift-F3', 'Shift-Mod-g'], inSearch: true, stopsKey: true, icon: 'chevron-up' }],
	['close-search', { name: 'Close the find and replace bar', group: 'Find and replace', run: closeSearchPanel, keys: ['Escape'], inSearch: true }],
	['select-matches', { name: 'Select every occurrence of the selection', group: 'Find and replace', run: selectSelectionMatches, keys: ['Mod-Shift-l'] }],
	['go-to-line', { name: 'Go to line', group: 'Find and replace', run: gotoLine, keys: ['Mod-Alt-g'] }],
	['select-next', { name: 'Select next occurrence', group: 'Find and replace', run: selectNextOccurrence, keys: ['Mod-d'], stopsKey: true, icon: 'text-cursor-input' }],

	['next-symbol', { name: 'Next occurrence of the symbol', group: 'Code', run: nextSymbol, keys: ['F7'], stopsKey: true, icon: 'arrow-down-from-line' }],
	['previous-symbol', { name: 'Previous occurrence of the symbol', group: 'Code', run: previousSymbol, keys: ['Shift-F7'], stopsKey: true, icon: 'arrow-up-from-line' }],
	['definition', { name: 'Go to the definition, or from there to the usages', group: 'Code', run: ask('goToDefinition'), keys: ['Mod-b'], stopsKey: true, icon: 'locate-fixed' }],
	['usages', { name: 'Find usages', group: 'Code', run: ask('findUsages'), keys: ['Alt-F7'], stopsKey: true, icon: 'text-search' }],
	['structure', { name: 'Structure of the file', group: 'Code', run: ask('showStructure'), keys: ['Mod-F12'], stopsKey: true, icon: 'list-tree' }],
	// They leave the key to Obsidian, which goes back and forward by files,
	// when there is no place to go to.
	['back', { name: 'Back to where the jump started', group: 'Code', run: ask('goBack'), keys: ['Mod-Alt-ArrowLeft'], icon: 'undo-dot' }],
	['forward', { name: 'Forward again', group: 'Code', run: ask('goForward'), keys: ['Mod-Alt-ArrowRight'], icon: 'redo-dot' }],
	['select-symbol', { name: 'Select the symbol everywhere in the file, to rename it', group: 'Code', run: selectSymbol, keys: ['Shift-F6'], stopsKey: true, icon: 'replace-all' }],
	['join-lines', { name: 'Join lines', group: 'Lines', run: joinLines, keys: ['Ctrl-Shift-j'] }],

	['terminal', { name: 'Show or hide the terminal', group: 'Terminal', run: ask('toggleTerminal'), keys: ['F12', 'Alt-F12'], computer: true }],
	['run-file', { name: 'Run the file in the terminal', group: 'Terminal', run: ask('runFile'), keys: ['Shift-F10'], mac: ['Shift-F10', 'Ctrl-r'], computer: true }],

	['undo', { name: 'Undo', group: 'Undo', run: undo, keys: ['Mod-z'], stopsKey: true, icon: 'undo-2' }],
	['redo', { name: 'Redo', group: 'Undo', run: redo, keys: ['Mod-y', 'Mod-Shift-z'], mac: ['Mod-Shift-z'], stopsKey: true, icon: 'redo-2' }],
	['undo-selection', { name: 'Undo a change of the selection', group: 'Undo', run: undoSelection, keys: ['Mod-u'], stopsKey: true }],
	['redo-selection', { name: 'Redo a change of the selection', group: 'Undo', run: redoSelection, keys: ['Alt-u'], mac: ['Mod-Shift-u'], stopsKey: true }],

	['fold', { name: 'Fold', group: 'Fold', run: foldCode, keys: ['Ctrl-Shift-['], mac: ['Mod-Alt-['], folding: true, icon: 'fold-vertical' }],
	['unfold', { name: 'Unfold', group: 'Fold', run: unfoldCode, keys: ['Ctrl-Shift-]'], mac: ['Mod-Alt-]'], folding: true, icon: 'unfold-vertical' }],
	['fold-all', { name: 'Fold all', group: 'Fold', run: foldAll, keys: ['Ctrl-Alt-['], folding: true }],
	['unfold-all', { name: 'Unfold all', group: 'Fold', run: unfoldAll, keys: ['Ctrl-Alt-]'], folding: true }],
]);
