// Translate between math-expressions and the Guppy editor.
//
// This file has no dependencies and does not touch the DOM, so it can
// be tested without a browser; see test/guppy-syntax.js

// The Guppy symbols (named by their "type" in /public/json/symbols.json)
// for the functions that math-expressions also understands
var functionTypes = {
    'sin': 'sin', 'cos': 'cos', 'tan': 'tan',
    'sec': 'sec', 'csc': 'csc', 'cot': 'cot',
    'arcsin': 'arcsin', 'arccos': 'arccos', 'arctan': 'arctan',
    'log': 'log', 'ln': 'ln',
    'sqrt': 'squareroot',
    'abs': 'absolutevalue'
};

// The greek letters in /public/json/symbols.json
var greekLetters = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'omicron', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'];

////////////////////////////////////////////////////////////////
// From a math-expressions syntax tree to a Guppy syntax tree, as
// accepted by Guppy's import_ast.
//
// Expression.toXML() cannot be used for this, because it puts
// subtraction (which math-expressions stores as x + (-y)) and negation
// into the editor as broken XML: n-1 is displayed as n+(-) and can no
// longer be read back.

function bracket( ast ) {
    return ['bracket', [ast]];
}

// If the tree is the negation of something, return that something.
// Older versions of math-expressions parse -2 as ['-', 2] and newer
// versions parse it as the number -2.
function negated( tree ) {
    if ((typeof tree === 'number') && (tree < 0))
	return -tree;

    if (Array.isArray(tree) && (tree[0] === '-') && (tree.length == 2))
	return tree[1];

    return undefined;
}

function isSum( tree ) {
    return Array.isArray(tree) && (tree[0] === '+');
}

// Would this be written with a leading minus sign?
function startsWithMinus( tree ) {
    if (negated(tree) !== undefined)
	return true;

    if (Array.isArray(tree) && (tree[0] === '*'))
	return startsWithMinus(tree[1]);

    return false;
}

// Whatever follows a plus or a minus sign
function term( tree ) {
    if (isSum(tree) || startsWithMinus(tree))
	return bracket( convert(tree) );

    return convert(tree);
}

function factor( tree, isFirst ) {
    if (isSum(tree) || (!isFirst && startsWithMinus(tree)))
	return bracket( convert(tree) );

    return convert(tree);
}

// The base of a power, and anything else with something attached to it
function base( tree ) {
    if ((typeof tree === 'string') || ((typeof tree === 'number') && (tree >= 0)))
	return convert(tree);

    return bracket( convert(tree) );
}

function convert( tree ) {
    if (typeof tree === 'number') {
	if (tree < 0)
	    return ['-', [convert(-tree)]];

	if (tree === Infinity)
	    return ['var', ['infinity']];

	// Guppy stores a number as its digits
	if (! String(tree).match( /^[0-9]+(\.[0-9]+)?$/ ))
	    throw new Error( 'Cannot display the number ' + tree );

	return ['val', [tree]];
    }

    if (typeof tree === 'string') {
	if (tree.match( /^[a-zA-Z]$/ ) || (tree === 'infinity') || (greekLetters.indexOf(tree) != -1))
	    return ['var', [tree]];

	throw new Error( 'Cannot display the symbol ' + tree );
    }

    if (!Array.isArray(tree))
	throw new Error( 'Cannot display ' + tree );

    var operator = tree[0];
    var operands = tree.slice(1);
    var result;

    if ((operator === '+') && (operands.length >= 1)) {
	result = convert(operands[0]);

	operands.slice(1).forEach( function(operand) {
	    if (negated(operand) !== undefined)
		result = ['-', [result, term(negated(operand))]];
	    else
		result = ['+', [result, term(operand)]];
	});

	return result;
    }

    if ((operator === '-') && (operands.length == 1))
	return ['-', [term(operands[0])]];

    if ((operator === '*') && (operands.length >= 1)) {
	result = factor(operands[0], true);

	operands.slice(1).forEach( function(operand) {
	    result = ['*', [result, factor(operand, false)]];
	});

	return result;
    }

    if ((operator === '/') && (operands.length == 2))
	return ['fraction', [convert(operands[0]), convert(operands[1])]];

    if ((operator === '^') && (operands.length == 2))
	return ['exponential', [base(operands[0]), convert(operands[1])]];

    if ((operator === '_') && (operands.length == 2))
	return ['subscript', [base(operands[0]), convert(operands[1])]];

    // sin^2(x) is stored as the function sin^2 applied to x; write it
    // as (sin(x))^2
    if ((operator === 'apply') && (operands.length == 2) &&
	Array.isArray(operands[0]) && (operands[0][0] === '^') && (operands[0].length == 3) &&
	(typeof operands[0][2] === 'number') && (operands[0][2] > 0))
	return ['exponential', [bracket( convert(['apply', operands[0][1], operands[1]]) ), convert(operands[0][2])]];

    if ((operator === 'apply') && (operands.length == 2) && (typeof operands[0] === 'string')) {
	// Guppy has no symbol for exp
	if (operands[0] === 'exp')
	    return ['exponential', [['var', ['e']], convert(operands[1])]];

	if (operands[0] === 'factorial')
	    return ['factorial', [base(operands[1])]];

	if (functionTypes.hasOwnProperty(operands[0]))
	    return [functionTypes[operands[0]], [convert(operands[1])]];

	throw new Error( 'Cannot display the function ' + operands[0] );
    }

    throw new Error( 'Cannot display ' + operator );
}

exports.fromTree = convert;

////////////////////////////////////////////////////////////////
// From the LaTeX that Guppy produces to LaTeX that math-expressions
// will parse.

// Guppy does not put a space after a command, so that pi times x is
// \pix, which is not a command.
var symbolCommands = new RegExp( '\\\\(' + greekLetters.concat(['infty']).join('|') + ')(?=[a-zA-Z])', 'g' );

exports.toLatex = function( latex ) {
    return latex
	.replace(/\\dfrac/g,'\\frac')
	.replace(/\\cdot/g, ' ')
	.replace(symbolCommands, '\\$1 ');
};
