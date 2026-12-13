// Plain-node regression test: pointer state must not survive a window blur.
// During a catch the rod reels while mouseDown is true; if the page loses
// focus mid-drag (Alt+Tab, popup) the browser never delivers mouseup, so a
// stale mouseDown keeps the line reeling after the player comes back.
import { Input } from '../src/core/Input.js';

let fails = 0;
const ok = ( c, msg ) => {

	if ( ! c ) { fails ++; console.log( 'FAIL', msg ); } else console.log( 'ok  ', msg );

};

function makeInput() {

	const listeners = { window: {}, document: {}, dom: {} };
	const add = ( bag ) => ( type, fn ) => ( bag[ type ] ||= [] ).push( fn );
	globalThis.window = { addEventListener: add( listeners.window ) };
	globalThis.document = { addEventListener: add( listeners.document ), pointerLockElement: null };
	const dom = { addEventListener: add( listeners.dom ), requestPointerLock: () => Promise.resolve() };
	const fire = ( bag, type, e = {} ) => ( bag[ type ] || [] ).forEach( ( fn ) => fn( e ) );
	return { input: new Input( dom ), listeners, fire };

}

{
	const { input, listeners, fire } = makeInput();
	fire( listeners.dom, 'mousedown', { button: 0 } );
	ok( input.mouseDown === true, 'left button down is tracked' );
	fire( listeners.window, 'mouseup', { button: 0 } );
	ok( input.mouseDown === false, 'left button up clears the state' );

	fire( listeners.dom, 'mousedown', { button: 0 } );
	fire( listeners.dom, 'mousedown', { button: 2 } );
	ok( input.mouseDown && input.rightDown, 'both buttons are tracked' );
	fire( listeners.window, 'blur' );
	ok( input.mouseDown === false, 'blur clears the left button' );
	ok( input.rightDown === false, 'blur clears the right button' );
}
{
	const { input, listeners, fire } = makeInput();
	fire( listeners.window, 'keydown', { code: 'KeyW', target: {}, preventDefault() {} } );
	ok( input.down( 'KeyW' ), 'key is down' );
	fire( listeners.window, 'blur' );
	ok( ! input.down( 'KeyW' ), 'blur clears keys (existing behaviour)' );
}
console.log( fails ? `${ fails } FAILED` : 'all passed' );
process.exit( fails ? 1 : 0 );
