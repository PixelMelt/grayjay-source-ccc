// media.ccc.de Plugin for Grayjay

const PLATFORM = 'media.ccc.de';
const BASE_URL = 'https://media.ccc.de';
const API_URL = 'https://api.media.ccc.de/public';
const STREAMING_URL = 'https://streaming.media.ccc.de';
const PAGE_SIZE = 50;
// The archive had 356 pages in December 2026 and only grows, so a random start always leaves plenty to scroll
const MAX_RANDOM_START_PAGE = 300;
const HEADERS = { Accept: 'application/json' };

const LANG_OPTIONS = ['', 'eng', 'deu', 'fra'];
const LANG_NAMES = {
	eng: 'English',
	deu: 'Deutsch',
	fra: 'Français',
	spa: 'Español',
	ita: 'Italiano',
	por: 'Português',
	rus: 'Русский',
	jpn: '日本語',
	zho: '中文',
	kor: '한국어',
	nld: 'Nederlands',
	pol: 'Polski',
	ara: 'العربية',
	tur: 'Türkçe',
};
const LANG_TO_2 = {
	eng: 'en',
	deu: 'de',
	fra: 'fr',
	spa: 'es',
	ita: 'it',
	por: 'pt',
	rus: 'ru',
	jpn: 'ja',
	zho: 'zh',
	kor: 'ko',
	nld: 'nl',
	pol: 'pl',
	ara: 'ar',
	tur: 'tr',
	ukr: 'uk',
	hin: 'hi',
	ind: 'id',
	vie: 'vi',
	tha: 'th',
	ces: 'cs',
	dan: 'da',
	fin: 'fi',
	ell: 'el',
	hun: 'hu',
	nor: 'no',
	ron: 'ro',
	swe: 'sv',
	cat: 'ca',
	hrv: 'hr',
	slk: 'sk',
	srp: 'sr',
	bul: 'bg',
	heb: 'he',
	lit: 'lt',
	lav: 'lv',
	est: 'et',
	slv: 'sl',
	gle: 'ga',
	eus: 'eu',
	glg: 'gl',
};

let _config = {};
let _settings = {};
let _logoCache = {};
let _logoCacheLoaded = false;

// API

// Returns null on HTTP failure
function fetchJson(path, baseUrl = API_URL) {
	const resp = http.GET(baseUrl + path, HEADERS);
	return resp.isOk ? JSON.parse(resp.body) : null;
}

function fetchJsonOrThrow(path, what) {
	const resp = http.GET(API_URL + path, HEADERS);
	if (!resp.isOk) throw new ScriptException('Failed to fetch ' + what + ': HTTP ' + resp.code);
	return JSON.parse(resp.body);
}

function fetchConference(acronym) {
	const conf = fetchJson('/conferences/' + encodeURIComponent(acronym));
	if (conf?.logo_url) _logoCache[acronym] = conf.logo_url;
	return conf;
}

function ensureLogoCacheLoaded() {
	if (_logoCacheLoaded) return;
	const data = fetchJson('/conferences');
	if (!data) return;
	for (const conf of data.conferences || []) _logoCache[conf.acronym] = conf.logo_url || '';
	_logoCacheLoaded = true;
}

function getConferenceLogo(acronym) {
	if (!acronym) return '';
	ensureLogoCacheLoaded();
	if (_logoCache[acronym] === undefined) _logoCache[acronym] = fetchConference(acronym)?.logo_url || '';
	return _logoCache[acronym];
}

// Lifecycle

source.enable = function (conf, settings) {
	_config = conf;
	_settings = settings ?? {};
};
source.disable = function () {};
source.saveState = function () {
	return '';
};

// Home / Search

source.getHome = function () {
	const isRandom = Number(_settings.homeOrder) === 1;
	const live = fetchLiveRooms()
		.filter(({ conference }) => conference.isCurrentlyStreaming)
		.map((liveRoom) => new PlatformVideo(liveVideoFields(liveRoom)));
	// /events is in no particular order
	return isRandom
		? new CCCHomePager('/events', Math.ceil(Math.random() * MAX_RANDOM_START_PAGE), live)
		: new CCCHomePager('/events/recent', 1, live);
};
source.searchSuggestions = function () {
	return [];
};

const BASIC_CAPS = function () {
	return new ResultCapabilities([Type.Feed.Mixed], [Type.Order.Chronological], []);
};
source.getSearchCapabilities = BASIC_CAPS;
source.getSearchChannelContentsCapabilities = BASIC_CAPS;
source.getChannelCapabilities = BASIC_CAPS;

source.search = function (query) {
	const events = fetchJson('/events/search?q=' + encodeURIComponent(query))?.events || [];
	return new VideoPager(events.map(mapEventToVideo), false);
};
source.searchChannels = function (query) {
	return new CCCConferencePager(query);
};
source.searchChannelContents = function (channelUrl, query) {
	return getConferenceVideos(channelUrl, query);
};

// Channels

source.isChannelUrl = function (url) {
	return CONFERENCE_URL.test(url);
};

source.getChannel = function (url) {
	const conf = fetchJsonOrThrow('/conferences/' + encodeURIComponent(extractConferenceAcronym(url)), 'conference');
	if (conf.logo_url) _logoCache[conf.acronym] = conf.logo_url;

	const channel = mapConferenceToChannel(conf);
	if (conf.link) channel.links['Website'] = conf.link;
	if (conf.schedule_url) channel.links['Schedule'] = conf.schedule_url;
	return channel;
};

source.getChannelContents = function (url) {
	return getConferenceVideos(url);
};

function getConferenceVideos(channelUrl, query) {
	const conf = fetchConference(extractConferenceAcronym(channelUrl));
	const events = filterByQuery(conf?.events || [], query, (e) => [e.title, e.description, ...(e.persons || []), ...(e.tags || [])]);
	events.sort((a, b) => toMillis(b.date) - toMillis(a.date));
	return new VideoPager(events.map(mapEventToVideo), false);
}

// Content Details

source.isContentDetailsUrl = function (url) {
	return /media\.ccc\.de\/v\/[^/?#]+/.test(url) || LIVE_ROOM_URL.test(url);
};

source.getContentDetails = function (url) {
	if (LIVE_ROOM_URL.test(url)) return getLiveDetails(url);

	const identifier = extractEventIdentifier(url);
	if (!identifier) throw new ScriptException('Invalid event URL: ' + url);

	const event = fetchJsonOrThrow('/events/' + encodeURIComponent(identifier), 'event');
	const fields = videoFields(event);
	const details = new PlatformVideoDetails({
		...fields,
		shareUrl: fields.url,
		description: buildDescription(event),
		video: buildVideoSources(event),
		rating: new RatingLikes(0),
		subtitles: buildSubtitles(event),
	});

	if (event.thumbnails_url && event.length) {
		details.getSeekThumbnailProvider = () => new SeekThumbnailProvider(event);
	}

	const acronym = eventConferenceAcronym(event);
	if (acronym) {
		details.getContentRecommendations = function () {
			const siblings = (fetchConference(acronym)?.events || []).filter((e) => e.guid !== event.guid);
			for (let i = siblings.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[siblings[i], siblings[j]] = [siblings[j], siblings[i]];
			}
			// Related talks first, the rest stay shuffled
			const weights = Object.fromEntries((event.related || []).map((r) => [r.event_guid, r.weight]));
			siblings.sort((a, b) => (weights[b.guid] || 0) - (weights[a.guid] || 0));
			return new ContentPager(siblings.slice(0, 25).map(mapEventToVideo), false);
		};
	}

	return details;
};

source.getComments = function () {
	return new CommentPager([], false);
};
source.getSubComments = function () {
	return new CommentPager([], false);
};

// Pagers

class CCCHomePager extends VideoPager {
	constructor(path, page, live = []) {
		let events = fetchJson(path + '?page=' + page)?.events || [];
		const hasMore = events.length >= PAGE_SIZE;
		const lang = LANG_OPTIONS[_settings.preferredLanguage];
		if (lang) events = events.filter((e) => e.original_language?.includes(lang));
		super([...live, ...events.map(mapEventToVideo)], hasMore);
		this._path = path;
		this._page = page;
	}
	nextPage() {
		return new CCCHomePager(this._path, this._page + 1);
	}
}

class CCCConferencePager extends ChannelPager {
	constructor(query) {
		const conferences = filterByQuery(fetchJson('/conferences')?.conferences || [], query, (c) => [c.title, c.acronym, c.description]);
		conferences.sort((a, b) => toMillis(b.event_last_released_at) - toMillis(a.event_last_released_at));
		super(conferences.map(mapConferenceToChannel), false);
	}
	// Grayjay's own ChannelPager.nextPage() throws a ReferenceError
	nextPage() {
		return new ChannelPager([], false);
	}
}

function filterByQuery(items, query, getTexts) {
	if (!query) return items;
	const q = query.toLowerCase();
	return items.filter((item) => getTexts(item).some((text) => text?.toLowerCase().includes(q)));
}

// Mapping

function videoFields(event) {
	return {
		id: new PlatformID(PLATFORM, event.guid, _config.id),
		name: event.title || 'Untitled',
		thumbnails: buildThumbnails(event),
		author: buildAuthorLink(event),
		datetime: Math.floor(toMillis(event.release_date || event.date) / 1000),
		duration: event.length || 0,
		viewCount: event.view_count || 0,
		url: event.frontend_link || BASE_URL + '/v/' + event.slug,
		isLive: false,
	};
}

function mapEventToVideo(event) {
	return new PlatformVideo(videoFields(event));
}

function mapConferenceToChannel(conf) {
	return new PlatformChannel({
		id: new PlatformID(PLATFORM, conf.acronym, _config.id),
		name: conf.title || conf.acronym,
		thumbnail: conf.logo_url || '',
		banner: conf.logo_url || '',
		subscribers: 0,
		description: conf.description || '',
		url: BASE_URL + '/c/' + conf.acronym,
		links: {},
	});
}

// Video sources (CCC files are muxed video+audio; uses VideoSourceDescriptor)

function buildVideoSources(event) {
	if (String(_settings.audioOnly) === 'true') {
		const audioSources = buildAudioSources(event);
		if (audioSources.length) return new UnMuxVideoSourceDescriptor([], audioSources);
	}

	const sources = (event.recordings || [])
		.filter((rec) => rec.mime_type?.startsWith('video/'))
		.map((rec) => {
			const source = new VideoUrlSource({
				url: rec.recording_url,
				name: buildVideoLabel(rec),
				width: rec.width || 0,
				height: rec.height || 0,
				container: rec.mime_type.split(';')[0],
				codec: matchRecording(CODECS, rec) || '',
				bitrate: estimateBitrate(rec),
				duration: rec.length || event.length || 0,
			});
			// Set afterwards because the VideoUrlSource constructor drops it
			source.priority = isPreferredRecording(rec, event);
			return source;
		});
	sources.sort((a, b) => (b.height || 0) - (a.height || 0));
	return new VideoSourceDescriptor(sources);
}

// SD files are 16:9 stored as 720x576. Grayjay ignores the pixel aspect ratio when sizing the portrait player and crops them,
// so default to a square-pixel file, skipping dubs and slides-only recordings.
function isPreferredRecording(rec, event) {
	const isSd = rec.width === 720 && rec.height === 576;
	return !isSd && !/slides/i.test(rec.folder) && isOriginalLanguage(rec, event);
}

function isOriginalLanguage(rec, event) {
	const mainLanguage = (languages) => languages?.split('-')[0];
	return mainLanguage(rec.language) === mainLanguage(event.original_language);
}

function buildAudioSources(event) {
	return (event.recordings || [])
		.filter((rec) => rec.mime_type?.startsWith('audio/'))
		.map((rec) => {
			const format = matchRecording(AUDIO_FORMATS, rec) || rec.mime_type;
			const source = new AudioUrlSource({
				url: rec.recording_url,
				name: format + ' ' + languageLabel(rec.language),
				container: rec.mime_type,
				codec: format.toLowerCase(),
				bitrate: estimateBitrate(rec),
				duration: rec.length || event.length || 0,
				language: LANG_TO_2[rec.language] || rec.language,
			});
			// Set afterwards because the AudioUrlSource constructor drops it
			source.priority = isOriginalLanguage(rec, event);
			return source;
		});
}

function buildSubtitles(event) {
	return (event.recordings || [])
		.filter((rec) => rec.mime_type === 'text/vtt' || rec.mime_type === 'application/x-subrip')
		.map((rec) => {
			const lang3 = rec.language || '';
			let label = formatLanguage(lang3);
			if (rec.state === 'auto') label += ' (auto)';
			if (rec.state === 'translated') label += ' (translated)';
			const url = subtitleUrl(rec);
			return {
				name: label,
				url,
				format: rec.mime_type,
				language: LANG_TO_2[lang3] || lang3,
				// Grayjay plays on without subtitles if this throws, but stops the video if it fails to load the URL itself
				getSubtitles() {
					const resp = http.GET(url, {});
					// Missing files can come back as an HTML error page with status 200
					if (!resp.isOk || !resp.body.includes('-->')) throw new ScriptException('Failed to fetch subtitles: HTTP ' + resp.code);
					return resp.body;
				},
			};
		});
}

// The API links subtitles on the CDN, which does not have them. These are the locations media.ccc.de itself uses.
function subtitleUrl(rec) {
	const base = rec.mime_type === 'text/vtt' ? 'https://static.media.ccc.de/media/' : BASE_URL + '/srt/';
	return rec.recording_url.replace('https://cdn.media.ccc.de/', base);
}

// Live streams

const LIVE_ROOM_URL = /streaming\.media\.ccc\.de\/([^/?#]+\/[^/?#]+)/;

function fetchLiveRooms() {
	const conferences = fetchJson('/streams/v2.json', STREAMING_URL) || [];
	return conferences
		.flatMap((conference) => conference.groups.flatMap((group) => group.rooms.map((room) => ({ conference, room }))))
		.filter(({ room }) => liveVideoStreams(room).length);
}

// Audio and slides streams have other types
function liveVideoStreams(room) {
	return room.streams.filter((stream) => stream.type === 'video' && stream.urls.hls);
}

function currentTalk({ room }) {
	const talk = room.talks?.current;
	return talk && !talk.special ? talk : null; // Special entries are pauses and gaps
}

function liveVideoFields(liveRoom) {
	const { conference, room } = liveRoom;
	const talk = currentTalk(liveRoom);
	return {
		id: new PlatformID(PLATFORM, room.link, _config.id),
		name: talk ? talk.title + ' (' + room.display + ')' : room.display,
		thumbnails: new Thumbnails([new Thumbnail(room.poster, 1080), new Thumbnail(room.thumb, 720)]),
		author: conferenceAuthorLink(conference.conference, conference.slug),
		datetime: talk?.start ?? Math.floor(Date.now() / 1000),
		url: room.link,
		isLive: true,
	};
}

function getLiveDetails(url) {
	const roomPath = extractSegment(url, LIVE_ROOM_URL);
	const liveRoom = fetchLiveRooms().find(({ room }) => extractSegment(room.link, LIVE_ROOM_URL) === roomPath);
	if (!liveRoom) throw new UnavailableException('This live stream has ended');

	const sources = liveVideoStreams(liveRoom.room)
		.sort((a, b) => a.isTranslated - b.isTranslated)
		.map(
			(stream) =>
				new HLSSource({ name: stream.display, url: stream.urls.hls.url, width: stream.videoSize?.[0], height: stream.videoSize?.[1] }),
		);
	const talk = currentTalk(liveRoom);
	const fields = liveVideoFields(liveRoom);
	return new PlatformVideoDetails({
		...fields,
		shareUrl: fields.url,
		description: [talk?.speaker, talk?.url, liveRoom.conference.description].filter(Boolean).join('\n\n'),
		video: new VideoSourceDescriptor(sources),
		live: sources[0],
		rating: new RatingLikes(0),
	});
}

// Seek bar previews

// thumbnails_url is a WebVTT file whose cues point at tiles in sprite sheets: "00:02.445 --> 00:04.890\nsheet-00.jpg?xywh=160,0,160,90"
class SeekThumbnailProvider {
	constructor(event) {
		this._url = event.thumbnails_url;
		// Every video has 1000 evenly spaced tiles, so the length in seconds is also the spacing in milliseconds
		this.resolutionMs = Math.ceil(event.length);
	}
	getThumbnail(positionMs) {
		this._tiles ??= this._fetchTiles();
		const tile = this._tiles.findLast((t) => t.time <= positionMs);
		return tile ? { url: tile.url, frames: this._tiles.filter((t) => t.url === tile.url) } : {};
	}
	_fetchTiles() {
		const resp = http.GET(this._url, {});
		if (!resp.isOk) return [];
		const baseUrl = this._url.slice(0, this._url.lastIndexOf('/') + 1);
		const cues = resp.body.matchAll(/([\d:.]+) --> .*\s+(.+)\?xywh=(\d+),(\d+),(\d+),(\d+)/g);
		return Array.from(cues, ([, start, file, x, y, w, h]) => ({
			url: baseUrl + file,
			time: Math.round(start.split(':').reduce((total, part) => total * 60 + Number(part), 0) * 1000),
			x: Number(x),
			y: Number(y),
			w: Number(w),
			h: Number(h),
		}));
	}
}

// Labels & codec detection

const FORMAT_LABELS = [
	[/h264/i, 'H.264'],
	[/av1/i, 'AV1'],
	[/webm/i, 'WebM'],
	[/ogg/i, 'Ogg'],
	[/mp4/i, 'MP4'],
];
const AUDIO_FORMATS = [
	[/opus/i, 'Opus'],
	[/mp3|mpeg/i, 'MP3'],
	[/ogg/i, 'Ogg'],
];
const CODECS = [
	[/h264/i, 'h264'],
	[/av0?1/i, 'av1'],
	[/webm/i, 'vp9'],
	[/ogg/i, 'theora'],
];

// The folder name (e.g. "h264-hd") is more specific than the MIME type
function matchRecording(table, rec) {
	const match = (value) => table.find(([pattern]) => pattern.test(value))?.[1];
	return match(rec.folder) || match(rec.mime_type);
}

function estimateBitrate(rec) {
	if (!rec.size || !rec.length) return 0;
	return Math.round((rec.size * 8 * 1024 * 1024) / rec.length);
}

function buildVideoLabel(rec) {
	const parts = [];
	if (rec.width && rec.height) parts.push(rec.height + 'p');
	if (/slides/i.test(rec.folder)) parts.push('Slides');
	parts.push(matchRecording(FORMAT_LABELS, rec) || rec.folder || rec.mime_type);
	if (/\bweb\b/i.test(rec.folder)) parts.push('Web');
	if (rec.high_quality) parts.push('HQ');
	if (rec.language) parts.push(languageLabel(rec.language));
	return parts.join(' ');
}

function languageLabel(languages) {
	return '[' + languages.split('-').map(formatLanguage).join(' / ') + ']';
}

// UI / metadata

function buildThumbnails(event) {
	const thumbnails = [];
	if (event.poster_url) thumbnails.push(new Thumbnail(event.poster_url, 1080));
	if (event.thumb_url) thumbnails.push(new Thumbnail(event.thumb_url, 720));
	return new Thumbnails(thumbnails.length ? thumbnails : [new Thumbnail('', 0)]);
}

function buildAuthorLink(event) {
	return conferenceAuthorLink(event.conference_title || 'Unknown Conference', eventConferenceAcronym(event));
}

function conferenceAuthorLink(title, acronym) {
	const url = acronym ? BASE_URL + '/c/' + acronym : BASE_URL;
	return new PlatformAuthorLink(new PlatformID(PLATFORM, acronym || title, _config.id), title, url, getConferenceLogo(acronym));
}

function buildDescription(event) {
	const parts = [];
	if (event.subtitle) parts.push(event.subtitle, '');
	if (event.persons?.length) {
		parts.push('Speakers:');
		for (const name of event.persons) parts.push('  ' + name + ' - ' + BASE_URL + '/search?p=' + encodeURIComponent(name));
	}
	if (event.original_language) parts.push('Language: ' + formatLanguage(event.original_language));
	const tags = (event.tags || []).filter((t) => !/^\d+$/.test(t) && t.length > 2);
	if (tags.length) parts.push('Tags: ' + tags.join(', '));
	if (event.link) parts.push('Event page: ' + event.link);
	if (parts.length && event.description) parts.push('', '---', '');
	if (event.description) parts.push(event.description);
	return parts.join('\n');
}

function formatLanguage(code) {
	return LANG_NAMES[code] || code;
}

// URL extraction

const CONFERENCE_URL = /(?:media\.ccc\.de\/c|api\.media\.ccc\.de\/public\/conferences)\/([^/?#]+)/;
const EVENT_URL = /(?:media\.ccc\.de\/v|api\.media\.ccc\.de\/public\/events)\/([^/?#]+)/;

function extractSegment(url, pattern) {
	const match = url.match(pattern);
	return match && decodeURIComponent(match[1]);
}

function extractConferenceAcronym(url) {
	const acronym = extractSegment(url, CONFERENCE_URL);
	if (!acronym) throw new ScriptException('Invalid conference URL');
	return acronym;
}

function eventConferenceAcronym(event) {
	return extractSegment(event.conference_url || '', /\/conferences\/([^/?#]+)/);
}

function extractEventIdentifier(url) {
	if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(url)) return url;
	return extractSegment(url, EVENT_URL);
}

// Utilities

function toMillis(dateStr) {
	return dateStr ? new Date(dateStr).getTime() : 0;
}
