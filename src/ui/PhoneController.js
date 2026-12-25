import { context, phoneView, PhoneInput, onPhoneInput } from '../core/PhoneInput.js';

const local = import.meta.env?.VITE_PHONE === 'local';
const relay = local ? location.origin : 'https://controller.plus';

export class PhoneController {

	constructor( app, ui ) {

		this.app = app;
		this.ui = ui;
		this.pad = new PhoneInput();
		this.attempt = 0;
		this.cleanup = [];
		this.online = false;
		const button = ( parent, name ) => {

			const b = document.createElement( 'button' );
			b.type = 'button';
			b.className = 'tw-phone tw-start-cta';
			b.textContent = name;
			b.onclick = () => this.open();
			parent.append( b );
			return b;

		};
		const start = button( ui.startEl.querySelector( '.tw-start-inner' ), 'Play with phone' );
		ui.startEl.querySelector( '.tw-start-keys' ).before( start );
		this.controls = button( ui.helpEl.querySelector( '.tw-help-head > div' ), 'Play with phone' );

		const dialog = this.dialog = document.createElement( 'dialog' );
		dialog.className = 'tw-phone tw-phone-dialog tw-interactive tw-glass';
		dialog.setAttribute( 'aria-labelledby', 'phone-title' );
		dialog.innerHTML = `
			<h2 id="phone-title">P1 · Phone</h2>
			<p role="status"></p>
			<img width="240" height="240" hidden alt="Scan to join Tidewater">
			<strong hidden></strong>
			<div><button class="tw-start-cta" type="button"></button>
			<button type="button">Cancel</button></div>`;
		this.status = dialog.querySelector( 'p' );
		this.qr = dialog.querySelector( 'img' );
		this.code = dialog.querySelector( 'strong' );
		[ this.action, this.cancel ] = dialog.querySelectorAll( 'button' );
		this.cancel.onclick = () => this.stop();
		dialog.oncancel = ( e ) => {

			e.preventDefault();
			if ( this.player && ! this.ui.startPhone ) {

				this.pairing = false;
				dialog.close();

			} else this.stop();

		};
		dialog.onkeydown = ( e ) => e.stopPropagation();
		ui.root.append( dialog );
		const { signal } = ui._ac;
		signal.addEventListener( 'abort', () => this.stop(), { once: true } );
		window.addEventListener( 'pagehide', () => this.stop(), { signal } );
		document.addEventListener( 'visibilitychange', () => {

			if ( document.hidden ) this.pad.reset();

		}, { signal } );

	}

	open() {

		if ( ! this.room ) this.show( local ? 'Local test relay · Browser controller' :
			'Connect to Controller+ at controller.plus. Its relay carries phone input and control layouts. Anyone with the code can control P1. No signup or app needed.', 'Connect', () => this.connect() );
		this.pad.reset();
		this.dialog.showModal();

	}

	show( message, label, action ) {

		this.status.textContent = message;
		this.action.hidden = ! label;
		this.action.textContent = label || '';
		this.action.onclick = action || null;
		this.cancel.textContent = this.player ? 'Disconnect · Use local controls' : 'Cancel';
		this.qr.hidden = this.code.hidden = true;
		this.qr.onerror = null;
		this.qr.removeAttribute( 'src' );
		this.code.textContent = '';

	}

	async connect() {

		const attempt = ++ this.attempt;
		this.show( 'Connecting to Controller+…' );
		try {

			const { createRoom, trackPlayers } = await import( '@controller-plus/sdk/relay-host' );
			if ( attempt !== this.attempt ) return;
			const abort = this.abort = new AbortController();
			const room = await createRoom( {
				game: { id: 'tidewater', name: 'Tidewater' }, maxPlayers: 1,
				relay, localControllers: false, peer: false,
				fetchImpl: ( url, options ) => fetch( url, {
					...options, signal: AbortSignal.any( [ options.signal, abort.signal ] ),
					credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
				} ),
			} );
			if ( attempt !== this.attempt ) return room.close();
			this.abort = null;
			this.room = room;
			this.pairing = true;
			this.invite( room );
			this.listen( room );
			this.players = trackPlayers( room, { changed: ( players ) => this.roster( players ) } );

		} catch {

			if ( attempt === this.attempt ) this.fail();

		}

	}

	invite( room ) {

		const codeHint = room.joinCode ? ' or use Enter Code in Controller+' : '';
		this.show( 'Scan with your phone camera' + codeHint + '. Choose “Join in your browser”. Keep this invitation private.' );
		if ( room.joinCode ) {

			this.code.textContent = room.joinCode;
			this.code.hidden = false;

		}

		if ( room.qrSVG ) {

			this.qr.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent( room.qrSVG );
			this.qr.hidden = false;
			this.qr.onerror = () => {

				this.qr.hidden = true;
				if ( ! room.joinCode && this.room === room && ! this.player ) this.fail();

			};

		} else if ( ! room.joinCode ) throw new Error( 'No invitation' );

	}

	listen( room ) {

		const listen = ( name, fn ) => this.cleanup.push( room.on( name, fn ) );
		this.cleanup.push( onPhoneInput( room, ( playerId, input ) => {

			if ( playerId !== this.player || ! this.online || document.hidden ) return;
			if ( ! input ) return this.pad.reset();
			if ( this.dialog.open || this.ui.startPhone ) {

				if ( this.mode === 'ready' && input.buttons[ 0 ] > 0.5 ) this.explore();
				return;

			}
			this.pad.receive( input, this.mode );

		} ) );
		listen( 'event', ( { playerId, event } ) => {

			if ( playerId === this.player && event === 'controller-leave' ) {

				this.stop();
				this.ui.toast( 'Phone disconnected · Local controls' );

			}

		} );
		listen( 'connection', ( { state } ) => {

			if ( state === 'disconnected' && this.room === room ) this.fail();

		} );
		listen( 'error', ( { code } ) => {

			if ( this.room === room && [ 'room_expired', 'room_closed', 'unauthorized', 'invalid_token', 'invalid_view' ].includes( code ) ) this.fail();

		} );

	}

	roster( players ) {

		const seat = this.player ? players.get( this.player ) : players.values().next().value;
		if ( ! seat ) {

			if ( this.player || ! players.online ) this.fail();
			return;

		}

		const online = players.online && seat.connected;
		if ( online === this.online && this.player ) return;
		this.player = seat.id;
		this.online = online;
		this.pad.reset();
		this.app.input.phone = online ? this.pad : null;
		this.controls.textContent = online ? 'P1 · Phone paired' : 'P1 · Phone reconnecting';
		if ( online ) {

			this.mode = null;
			this.update( 0 );
			if ( ! this.online ) return;
			this.show( 'Paired · P1 Phone. Turn sideways. Left stick moves, right stick looks. Use Controls (F1) to disconnect.', 'Explore', () => this.explore() );

		} else {

			this.show( 'Phone disconnected. Keep the original tab open to resume P1. If you closed it, disconnect here and pair again.', 'Back', () => { this.pairing = false; this.dialog.close(); } );

		}
		if ( ! this.dialog.open ) this.ui.toast( this.controls.textContent + ' · F1 for controls' );

	}

	explore() {

		this.pairing = false;
		this.dialog.close();
		this.ui.toggleHelp( false );
		if ( this.ui.startPhone ) this.ui.startPhone();
		else this.app.audio?.resume();

	}

	update( dt ) {

		if ( ! this.online ) return;
		const mode = this.pairing || this.ui.startPhone ? 'ready' : context( this.app, this.ui );
		if ( this.mode !== mode ) {

			this.mode = mode;
			try {

				this.room.view( this.player, phoneView( mode ) );

			} catch {

				this.fail();
				return;

			}

		}
		if ( this.dialog.open || this.ui.startPhone || ! this.app.input.enabled ) this.pad.reset();
		else this.pad.frame( this.app, this.ui, mode, dt );

	}

	fail() {

		const open = this.dialog.open;
		this.stop();
		this.show( 'Could not connect. Check your connection or continue with local controls.', 'Retry', () => this.connect() );
		if ( open ) this.dialog.showModal();
		else this.ui.toast( 'Phone unavailable · Retry in Controls (F1)' );

	}

	stop() {

		this.attempt ++;
		this.abort?.abort();
		this.abort = null;
		for ( const off of this.cleanup.splice( 0 ) ) off();
		this.players?.close();
		this.players = null;
		this.online = false;
		this.mode = null;
		this.pairing = false;
		this.player = null;
		this.pad.reset();
		this.app.input.phone = null;
		this.controls.textContent = 'Play with phone';
		this.dialog.close();
		this.show( '' );
		const room = this.room;
		this.room = null;
		try { room?.close(); } catch { /* local input is already restored */ }

	}

}
