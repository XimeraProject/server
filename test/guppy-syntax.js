'use strict';

// Tests for the translation between math-expressions and the Guppy
// math editor.  These need neither a database nor a browser:
//
//   mocha test/guppy-syntax.js

var assert = require('assert');
var guppySyntax = require('../public/javascripts/guppy-syntax');
var symbolFile = require('../public/json/symbols.json');

// The tests that parse expressions are skipped if math-expressions is
// not installed.  (Newer versions are ES modules with a default export.)
var Expression;
try {
    Expression = require('math-expressions');
    if (Expression.default)
	Expression = Expression.default;
} catch (err) {
    Expression = undefined;
}

// The symbols in /public/json/symbols.json by their type, with the
// templates filled in the way Guppy does
var symbols = {};
Object.keys(symbolFile).forEach( function(name) {
    var symbol = symbolFile[name];
    if (name.charAt(0) == '_')
	return;

    if (symbol.template) {
	symbol.values.forEach( function(value) {
	    var filled = JSON.parse( JSON.stringify(symbolFile._templates[symbol.template]).replace(/\{\$name\}/g, value) );
	    symbols[filled.attrs.type] = filled;
	});
    } else
	symbols[symbol.attrs.type] = symbol;
});

function symbol( type ) {
    assert.ok( symbols[type], 'symbols.json has a symbol of type ' + type );
    return symbols[type];
}

// The LaTeX that Guppy produces for a syntax tree, without Guppy
function render( ast ) {
    var name = ast[0];
    var args = ast[1];

    if (name === 'val')
	return String(args[0]);

    if (name === 'var')
	return (args[0].length == 1) ? args[0] : symbol(args[0]).output.latex;

    if (name === '+')
	return render(args[0]) + '+' + render(args[1]);

    if (name === '-')
	return (args.length == 1) ? ('-' + render(args[0])) : (render(args[0]) + '-' + render(args[1]));

    if (name === '*')
	return render(args[0]) + symbol('*').output.latex + render(args[1]);

    var latex = symbol(name).output.latex;
    args.forEach( function(arg, i) {
	latex = latex.replace( '{$' + (i+1) + '}', function() { return render(arg); } );
    });
    return latex;
}

describe('guppy-syntax', function () {
    describe('fromTree', function () {
	var n = ['var', ['n']];
	var x = ['var', ['x']];
	var one = ['val', [1]];
	var two = ['val', [2]];

	it('should turn adding a negation into a subtraction', function () {
	    // n-1 as parsed by math-expressions 2.0.0-alpha1
	    assert.deepEqual( guppySyntax.fromTree( ['+', 'n', ['-', 1]] ), ['-', [n, one]] );
	    // and as parsed by math-expressions 2.0.0-alpha96
	    assert.deepEqual( guppySyntax.fromTree( ['+', 'n', -1] ), ['-', [n, one]] );
	});

	it('should handle n*x^(n-1)', function () {
	    assert.deepEqual( guppySyntax.fromTree( ['*', 'n', ['^', 'x', ['+', 'n', ['-', 1]]]] ),
			      ['*', [n, ['exponential', [x, ['-', [n, one]]]]]] );
	});

	it('should handle a leading minus sign', function () {
	    assert.deepEqual( guppySyntax.fromTree( ['-', 'x'] ), ['-', [x]] );
	    assert.deepEqual( guppySyntax.fromTree( -2 ), ['-', [two]] );
	    assert.deepEqual( guppySyntax.fromTree( ['+', ['-', 'x'], 1] ), ['+', [['-', [x]], one]] );
	});

	it('should keep the parentheses that are needed', function () {
	    // a-(b-c)
	    assert.deepEqual( guppySyntax.fromTree( ['+', 'a', ['-', ['+', 'b', ['-', 'c']]]] ),
			      ['-', [['var', ['a']], ['bracket', [['-', [['var', ['b']], ['var', ['c']]]]]]]] );
	    // 3-(-2)
	    assert.deepEqual( guppySyntax.fromTree( ['+', 3, ['-', ['-', 2]]] ),
			      ['-', [['val', [3]], ['bracket', [['-', [two]]]]]] );
	    // (x+1)^2
	    assert.deepEqual( guppySyntax.fromTree( ['^', ['+', 'x', 1], 2] ),
			      ['exponential', [['bracket', [['+', [x, one]]]], two]] );
	    // (-x)^2 is not -x^2
	    assert.deepEqual( guppySyntax.fromTree( ['^', ['-', 'x'], 2] ),
			      ['exponential', [['bracket', [['-', [x]]]], two]] );
	    assert.deepEqual( guppySyntax.fromTree( ['-', ['^', 'x', 2]] ),
			      ['-', [['exponential', [x, two]]]] );
	    // 2(x+1) and x*(-2)
	    assert.deepEqual( guppySyntax.fromTree( ['*', 2, ['+', 'x', 1]] ),
			      ['*', [two, ['bracket', [['+', [x, one]]]]]] );
	    assert.deepEqual( guppySyntax.fromTree( ['*', 'x', -2] ),
			      ['*', [x, ['bracket', [['-', [two]]]]]] );
	});

	it('should not add parentheses where the layout makes them unnecessary', function () {
	    // (x-1)/(x+1)
	    assert.deepEqual( guppySyntax.fromTree( ['/', ['+', 'x', ['-', 1]], ['+', 'x', 1]] ),
			      ['fraction', [['-', [x, one]], ['+', [x, one]]]] );
	    // sqrt(x-1)
	    assert.deepEqual( guppySyntax.fromTree( ['apply', 'sqrt', ['+', 'x', ['-', 1]]] ),
			      ['squareroot', [['-', [x, one]]]] );
	    // e^(-x)
	    assert.deepEqual( guppySyntax.fromTree( ['^', 'e', ['-', 'x']] ),
			      ['exponential', [['var', ['e']], ['-', [x]]]] );
	});

	it('should use the symbols that Guppy has', function () {
	    assert.deepEqual( guppySyntax.fromTree( 'pi' ), ['var', ['pi']] );
	    assert.deepEqual( guppySyntax.fromTree( 'infinity' ), ['var', ['infinity']] );
	    assert.deepEqual( guppySyntax.fromTree( Infinity ), ['var', ['infinity']] );
	    assert.deepEqual( guppySyntax.fromTree( -Infinity ), ['-', [['var', ['infinity']]]] );
	    assert.deepEqual( guppySyntax.fromTree( ['apply', 'abs', 'x'] ), ['absolutevalue', [x]] );
	    assert.deepEqual( guppySyntax.fromTree( ['apply', 'exp', 'x'] ), ['exponential', [['var', ['e']], x]] );
	});

	it('should write sin^2(x) as (sin(x))^2', function () {
	    assert.deepEqual( guppySyntax.fromTree( ['apply', ['^', 'sin', 2], 'x'] ),
			      ['exponential', [['bracket', [['sin', [x]]]], two]] );
	});

	it('should refuse what the editor cannot display', function () {
	    [ ['apply', 'f', 'x'],		// f(x)
	      ['tuple', 1, 2],			// (1,2)
	      ['<', 'x', 3],			// x<3
	      ['apply', 'arccot', 'x'],
	      ['apply', ['^', 'f', ['-', 1]], 'x'],	// f^(-1)(x)
	      ['apply', ['^', 'sin', ['-', 1]], 'x'],
	      ['apply', ['prime', 'f'], 'x'],	// f'(x)
	      ['*', ['^', 'x', '-'], 1],	// x^-1 according to 2.0.0-alpha96
	      'xy',
	      1e-7,
	      NaN,
	      undefined ].forEach( function(tree) {
		  assert.throws( function() { guppySyntax.fromTree(tree); }, Error, JSON.stringify(tree) );
	      });
	});
    });

    describe('toLatex', function () {
	it('should separate a symbol from the letters after it', function () {
	    assert.equal( guppySyntax.toLatex('\\pix'), '\\pi x' );
	    assert.equal( guppySyntax.toLatex('2\\pir'), '2\\pi r' );
	    assert.equal( guppySyntax.toLatex('\\thetax+\\inftyy'), '\\theta x+\\infty y' );
	    assert.equal( guppySyntax.toLatex('\\pii'), '\\pi i' );
	    assert.equal( guppySyntax.toLatex('\\Omegat'), '\\Omega t' );
	});

	it('should leave real commands alone', function () {
	    [ '\\pi', '\\sin', '\\sqrt', '\\theta', '\\infty', '\\ln', '\\arcsin', '\\left', '\\right', '\\frac',
	      '\\psi', '\\phi', '\\eta', '\\epsilon', '\\tan', '\\sec', '\\log', '\\cos', '\\cot', '\\csc',
	      '\\arccos', '\\arctan', '\\Pi', '\\Phi', '\\Psi' ].forEach( function(command) {
		  assert.equal( guppySyntax.toLatex(command), command );
		  assert.equal( guppySyntax.toLatex(command + '\\left(x\\right)'), command + '\\left(x\\right)' );
		  assert.equal( guppySyntax.toLatex(command + '{x}'), command + '{x}' );
		  assert.equal( guppySyntax.toLatex(command + ' x'), command + ' x' );
	      });
	    assert.equal( guppySyntax.toLatex('\\pi\\theta'), '\\pi\\theta' );
	    assert.equal( guppySyntax.toLatex('\\sin\\left(\\pi\\right)'), '\\sin\\left(\\pi\\right)' );
	    assert.equal( guppySyntax.toLatex('\\left|x\\right|'), '\\left|x\\right|' );
	});

	it('should replace \\dfrac and \\cdot', function () {
	    assert.equal( guppySyntax.toLatex('\\dfrac{1}{2}\\cdotx'), '\\frac{1}{2} x' );
	    assert.equal( guppySyntax.toLatex('2\\cdot\\pi\\cdotx'), '2 \\pi x' );
	});
    });

    (Expression ? describe : describe.skip)('with math-expressions', function () {
	// What a student types, opens in the editor, and saves again
	function roundTrip( text ) {
	    var latex = render( guppySyntax.fromTree( Expression.fromText(text).tree ) );
	    return Expression.fromLatex( guppySyntax.toLatex(latex) );
	}

	[ 'n*x^(n-1)', 'n-1', 'x^(n-1)', '-x', '1-x^2', 'a-b-c', '(x-1)/(x+1)', 'e^(-x)', '-2x+3',
	  'sqrt(x-1)', 'sin(x)-cos(x)', '3-(-2)', 'a-(b-c)', '-(x+1)', 'x*-2', '-1/2', 'x^2-2x+1',
	  '(-x)^2', '-x^2', '(-2)^2', '(x+1)^2', '(x^2)^3', 'sin(x)^2', 'sin^2(x)', '1-cos^2(theta)',
	  '(x/y)^2', '(x+1)(x-1)',
	  '2pi x', 'pi r^2', 'cos(2 theta)', 'abs(x-1)', 'exp(x)', 'ln(x)/x', 'arctan(x/2)',
	  'x!', '(n+1)!', 'x_1', 'oo', '-oo', '2.5x', '1/3+x/(1-x)', 'a+(-2)x', 'x*(-2)*y',
	  'e^(-x^2/2)', 'n(n-1)/2', '1/(x-1)-1/(x+1)', '-1', '0.5' ].forEach( function(text) {
	      it('should keep the meaning of ' + text, function () {
		  assert.ok( roundTrip(text).equals( Expression.fromText(text) ),
			     text + ' came back as ' + roundTrip(text).toString() );
	      });
	  });

	it('should not lose the 1 in n*x^(n-1)', function () {
	    var latex = render( guppySyntax.fromTree( Expression.fromText('n*x^(n-1)').tree ) );
	    assert.equal( latex, 'n\\cdot{x}^{n-1}' );
	    assert.equal( roundTrip('n*x^(n-1)').toString(), Expression.fromText('n x^(n-1)').toString() );
	});

	it('should read \\pi followed by a letter (#568)', function () {
	    assert.throws( function() { Expression.fromLatex('\\pix'); } );
	    assert.ok( Expression.fromLatex( guppySyntax.toLatex('\\pix') ).equals( Expression.fromText('pi*x') ) );
	});
    });
});
