extends "res://scripts/voice_pack.gd"

const COMMANDER_MANIFEST = "res://assets/voice/dazhong/manifest.json"

var book_id="cet4"
var commander_clips: Array = []
var commander_pages: Dictionary = {}

func _ready() -> void:
	super._ready()
	if not FileAccess.file_exists(COMMANDER_MANIFEST): return
	var pack = JSON.parse_string(FileAccess.get_file_as_string(COMMANDER_MANIFEST))
	if not pack is Dictionary: return
	commander_clips = pack.get("clips", []).filter(func(clip):
		return ResourceLoader.exists("res://assets/voice/" + str(clip.file)))
	commander_pages = pack.get("pages", {})
	clips.append_array(commander_clips)

func has_commander_voice() -> bool:
	return not commander_clips.is_empty()

func opening_page(book: String) -> bool:
	if not has_commander_voice(): return super.opening_page(book)
	return enter_page("home", book, "home")

func suitable(clips_for_event:Array,book:String) -> Array:
	if book not in ["zk","gk"] and not book.begins_with("tb:"):return clips_for_event
	return clips_for_event.filter(func(clip):
		var caption=str(clip.get("caption",""))
		for exam in ["四六级","四级","六级","考研"]:
			if exam in caption:return false
		return true)

func page_candidates(key:String,book:String) -> Array:
	if has_commander_voice():
		var clip_id = commander_pages.get(key, "")
		return commander_clips.filter(func(clip): return clip.id == clip_id)
	return suitable(super.page_candidates(key,book),book)

func event_clips(event:String) -> Array:
	if has_commander_voice():
		return commander_clips.filter(func(clip): return event in clip.events)
	return suitable(super.event_clips(event),book_id)

func replay_result(won: bool) -> void:
	var candidates = event_clips("victory" if won else "defeat")
	if not candidates.is_empty(): preview(str(candidates[0].id))
