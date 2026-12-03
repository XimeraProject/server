var $ = require('jquery');

// https://github.com/daniel3735928559/guppy
var Guppy = require('guppy-dev/src/guppy.js');

var Expression = require('math-expressions');
var guppySyntax = require('./guppy-syntax');
var guppyDiv = undefined;
var callback = undefined;

// Show a message for humans, with the technical details in a tooltip
function showError( message, details ) {
    $('#guppy-error').text(message).attr('title', details ? details.toString() : null);
}

function clearError() {
    showError('');
}

// What is in the editor right now, as an Expression
function editorContents() {
    return Expression.fromLatex( guppySyntax.toLatex( guppyDiv.engine.get_content('latex') ) );
}

$(function() {
    if ($("#guppy").length > 0) {
	Guppy.init({"path":"/lib/guppy",
		    "symbols":"/public/json/symbols.json"
		   });
	
	guppyDiv = new Guppy("guppy", {
 	    settings: {
		"buttons": []
	    },
	    "events":{
		'change': clearError,
		'done': function(event) {
		    if (guppyDiv.engine.doc.is_blank()) {
			showError( 'There is nothing to save yet.  Enter an expression, or choose Cancel.' );
			return;
		    }

		    try {
			var output = editorContents().toString();

			// Newer versions of math-expressions do not throw
			// on an empty box, but parse it as a blank
			if (String(output).indexOf('\uFF3F') != -1)
			    throw new Error( 'There is an empty box in ' + output );

			$('#guppymathModal').modal('hide');

			callback( null, output );
		    } catch (err) {
			showError( 'Sorry, this expression could not be read.  Check that nothing is missing or left empty, such as a denominator, an exponent, or the inside of parentheses.', err );
		    }
		}
	    }
	});

	// Guppy redraws the editor after every change.  When the math is
	// larger than the editor, scroll to keep the cursor in view.
	if (window.MutationObserver) {
	    new MutationObserver( function() {
		var editor = document.getElementById("guppy");
		var cursor = $(editor).find('.katex-html .main_cursor').get(0);
		if (!cursor) return;

		var margin = 20;
		var inside = editor.getBoundingClientRect();
		var at = cursor.getBoundingClientRect();

		if (at.right > inside.right - margin)
		    editor.scrollLeft += at.right - inside.right + margin;
		else if (at.left < inside.left + margin)
		    editor.scrollLeft -= inside.left + margin - at.left;

		if (at.bottom > inside.bottom - margin)
		    editor.scrollTop += at.bottom - inside.bottom + margin;
		else if (at.top < inside.top + margin)
		    editor.scrollTop -= inside.top + margin - at.top;
	    }).observe( document.getElementById("guppy"), { childList: true } );
	}

	function symbolizer( id, sym ) {
	    $('#guppy-' + id).mousedown( function(event) {
		guppyDiv.engine.insert_symbol(sym);
		event.stopImmediatePropagation();
		document.getElementById("guppy").focus();		
	    } );
	}

	function stringizer( id, str ) {
	    $('#guppy-' + id).mousedown( function(event) {
		guppyDiv.engine.insert_string(str);
		event.stopImmediatePropagation();
		document.getElementById("guppy").focus();
	    } );
	}	

	symbolizer( 'pi', 'pi' );
	symbolizer( 'theta', 'theta' );
	symbolizer( 'phi', 'phi' );
	symbolizer( 'rho', 'rho' );
	symbolizer( 'infinity', 'infinity' );
	
	symbolizer( 'sqrt', 'sqrt' );
	symbolizer( 'root', 'root' );
	stringizer( 'times', '*' );
	stringizer( 'plus', '+' );
	stringizer( 'minus', '-' );
	symbolizer( 'slash', 'frac' );
	symbolizer( 'paren', 'paren' );
	symbolizer( 'abs', 'abs' );
	symbolizer( 'exp', 'exp' );

	stringizer( 'sin', 'sin' );
	stringizer( 'cos', 'cos' );
	stringizer( 'tan', 'tan' );
	stringizer( 'log', 'log' );
	stringizer( 'ln', 'ln' );
	stringizer( 'arcsin', 'arcsin' );
	stringizer( 'arccos', 'arccos' );
	stringizer( 'arctan', 'arctan' );
	
	$('#guppy-etothe').mousedown( function(event) {
	    guppyDiv.engine.insert_string('e');
	    guppyDiv.engine.insert_symbol('exp');	    
	    event.stopImmediatePropagation();
	    document.getElementById("guppy").focus();		
	} );

    }

    $('#guppy-save-button').click( function() {
	guppyDiv.engine.done();
    });
});


module.exports.launch = function( text, f ) {
    callback = f;
    clearError();

    try {
	if (text.match(/^ *$/)) {
	    guppyDiv.engine.set_content('<m><e></e></m>');
	} else {
	    var expression = Expression.fromText( text );
	    guppyDiv.engine.import_ast( guppySyntax.fromTree( expression.tree ) );

	    // An empty editor is better than one that silently shows
	    // something other than what was typed
	    if (! editorContents().equals( expression ))
		throw new Error( 'The editor does not show ' + text );
	}
    } catch (err) {
	guppyDiv.engine.set_content('<m><e></e></m>');	
	showError( 'What you typed could not be shown in the editor, so the editor is empty.  Choose Cancel to keep what you typed.', err );
    }
    
    $('#guppymathModal').modal('show');
    guppyDiv.activate();    
};
