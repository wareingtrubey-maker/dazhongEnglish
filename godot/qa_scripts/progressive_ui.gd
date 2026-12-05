extends "res://qa_scripts/curriculum_ui.gd"

func key_press(code:int,unicode:int=0) -> void:
	for pressed in [true,false]:
		var event=InputEventKey.new()
		event.keycode=code;event.unicode=unicode if pressed else 0;event.pressed=pressed
		root.push_input(event,true)
	await process_frame

func type_word(game,word:String) -> bool:
	if not await wait_for(func():return is_instance_valid(game.field),"Spelling input missing"):return false
	if not await click_control(game.field):return false
	for letter in word:
		await key_press(letter.to_upper().unicode_at(0),letter.unicode_at(0))
	if not check(game.field.text==word,"Actual keyboard characters were lost: "+game.field.text):return false
	await key_press(KEY_ENTER)
	return true

func check_commander_clip(game,id:String) -> bool:
	if not await wait_for(func():return game.mentor_voice.active_clip.get("id","")==id,"Commander cue did not play: "+id):return false
	if not check(game.mentor_voice.player.playing,"Commander stream did not start: "+id):return false
	var comms=game.Communications.presentation(game)
	return check(comms.mode=="voice" and comms.speaker=="大中老师","Commander subtitle was attributed incorrectly: "+id)

func check_commander_preview(game,book:String) -> bool:
	var voice=game.mentor_voice
	if not check(voice.has_commander_voice(),"Commander voice pack was not loaded"):return false
	var opening_id=str(voice.commander_pages.get("home",""))
	if not check(not opening_id.is_empty(),"Commander opening cue is missing"):return false
	# Enter another page first so the startup voice route runs even if home was already drawn.
	game.go("modes")
	if not check(voice.opening_page(book),"Startup did not route to the commander voice"):return false
	if not await check_commander_clip(game,opening_id):return false
	game.go("voices")
	if not check(game.voice_library_group=="大中老师","Voice library did not default to the commander"):return false
	game.voice_library_group="原版录音"
	game.preview_voice("local_30")
	if not check(voice.active_clip.get("id","")=="local_30" and voice.player.playing,"Original recording could not be previewed"):return false
	if not check(game.Communications.presentation(game).speaker=="原版录音","Original recording was attributed to the commander"):return false
	game.voice_library_group="大中老师"
	game.voice_library_selected=opening_id
	game.rebuild()
	for child in game.ui.get_children():
		if child is Button and child.text=="重新试听":
			if not await click_control(child):return false
			return await check_commander_clip(game,opening_id)
	return check(false,"Commander replay button was not found")

func run() -> void:
	AudioServer.set_bus_mute(0,true)
	var game=load("res://scenes/main.tscn").instantiate()
	root.add_child(game)
	if not await wait_for(func():return game.bridge.ready_to_play,"Bridge unavailable"):return
	game.mentor_voice.enabled=true
	game.battle_audio.words_enabled=false
	var book="tb:pep-primary-g5-s1-new#u1"
	if not await check_commander_preview(game,book):return
	await game.qa_command("book_plan_save",{"id":book,"batch":5,"goal":5,"difficulty":"all"})
	game.mode_choice=0;game.go("modes")
	if not await click_named(game,"EnterMode"):return
	if not await wait_for(func():return game.textbook_ui.opened,"Textbook selector missing"):return
	if not await click_named(game,"TextbookVolume_pep-primary-g5-s1-new"):return
	if not await click_named(game,"TextbookUnit_u1"):return
	if not await click_named(game,"StartTextbookAction"):return
	if not await wait_for(func():return game.page=="battle" and game.data.get("choice") is Dictionary,"Recognition battle missing"):return
	if not await check_commander_clip(game,"dazhong_recognize"):return
	await capture(game,"progressive-stage1-desktop")
	var meanings={"team":"队","player":"运动员","him":"他","lovely":"美丽的","clever":"聪明的"}
	for i in 5:
		if not await wait_for(func():return game.data.index==i and game.data.cooldown<=0,"Recognition question timed out"):return
		var answer=-1
		for j in game.data.choice.options.size():
			if game.data.choice.options[j].label==meanings[game.data.word.word]:answer=j;break
		if not check(answer>=0,"Correct glossary option missing"):return
		if not await click_named(game,"ChoiceOption_"+str(answer)):return
	if not await wait_for(func():return game.data.get("answerMode")=="spelling" and is_instance_valid(game.field),"Second-stage input did not appear"):return
	if not await check_commander_clip(game,"dazhong_spell"):return
	if not check(game.data.choice==null and game.data.prompt==game.data.word.meaning,"Spelling prompt leaked the English answer"):return
	if not check(game.state().get("outcome")==null,"Choices prematurely ended the mission"):return
	await capture(game,"progressive-stage2-desktop")
	var index=int(game.data.index)
	var word=str(game.data.word.word)
	if not await type_word(game,word):return
	if not await wait_for(func():return int(game.data.index)>index,"Actual typing and Enter did not advance"):return
	if not check(game.data.learningMission.recalled==1,"Typed recall did not count"):return
	# Change to phone layout during spelling: it must remain a text-entry question.
	root.size=Vector2i(960,540)
	game.mobile_ui.last_size=Vector2i.ZERO
	game.mobile_ui.sync(game)
	game.rebuild()
	if not await wait_for(func():return game.mobile_ui.enabled and is_instance_valid(game.field) and game.field.name=="SpellingInput","Mobile spelling input missing"):return
	await capture(game,"progressive-stage2-mobile")
	word=str(game.data.word.word)
	if not await click_control(game.field):return
	await key_press(word[0].to_upper().unicode_at(0),word[0].unicode_at(0))
	game.rebuild()
	await process_frame
	if not check(game.field.text==word[0],"Mobile draft lost during rebuild"):return
	for letter in word.substr(1):await key_press(letter.to_upper().unicode_at(0),letter.unicode_at(0))
	if not check(game.field.text==word,"Mobile keyboard characters missing: got "+game.field.text+" wanted "+word+" focus="+str(game.field.has_focus())+" caret="+str(game.field.caret_column)):return
	index=int(game.data.index)
	await key_press(KEY_ENTER)
	if not await wait_for(func():return int(game.data.index)>index,"Mobile Enter did not submit spelling"):return
	if not check(game.data.learningMission.recalled==2,"Mobile recall count incorrect"):return
	if not check(game.field.text.is_empty(),"Next word retained previous answer"):return
	await capture(game,"progressive-mobile-after-answer")
	print("PROGRESSIVE_UI_QA_OK commander startup, replay and both stage cues, original preview, and real desktop/mobile typing with draft retained")
	quit(0)
