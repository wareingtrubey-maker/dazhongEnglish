extends SceneTree

const WAIT_SECONDS=10.0

func _initialize() -> void:
	call_deferred("run")

func check(ok:bool,message:String) -> bool:
	if not ok:
		push_error("CURRICULUM_UI_QA_FAILED: "+message)
		quit(2)
	return ok

func wait_for(predicate:Callable,message:String) -> bool:
	var deadline=Time.get_ticks_msec()+int(WAIT_SECONDS*1000)
	while not predicate.call():
		if Time.get_ticks_msec()>=deadline:return check(false,message)
		await process_frame
	return true

func capture(game,name:String) -> void:
	game.queue_redraw()
	await process_frame
	await RenderingServer.frame_post_draw
	var path=ProjectSettings.globalize_path("res://../outputs/curriculum-qa")
	DirAccess.make_dir_recursive_absolute(path)
	root.get_texture().get_image().save_png(path+"/"+name+".png")

func click_control(control:Control) -> bool:
	if not check(is_instance_valid(control),"Missing click target"):return false
	if control is BaseButton and not check(not control.disabled,"Click target disabled: "+str(control.name)):return false
	# Feed real viewport events through _input and GUI hit testing. Emitting
	# Button.pressed directly bypasses consumed mouse events and disabled state.
	await process_frame
	await RenderingServer.frame_post_draw
	var point=control.get_global_transform_with_canvas()*(control.size/2)
	var motion=InputEventMouseMotion.new()
	motion.position=point;motion.global_position=point
	root.push_input(motion,true)
	await process_frame
	for pressed in [true,false]:
		var event=InputEventMouseButton.new()
		event.position=point;event.global_position=point
		event.button_index=MOUSE_BUTTON_LEFT
		event.button_mask=MOUSE_BUTTON_MASK_LEFT if pressed else 0
		event.pressed=pressed
		root.push_input(event,true)
	await process_frame
	return true

func click_named(game,name:String) -> bool:
	var target=game.ui.get_node_or_null(name)
	if not check(target is Control,"Missing control: "+name):return false
	return await click_control(target)

func click_volume(game,id:String) -> bool:
	if not await click_named(game,"TextbookVolume_"+id):return false
	return check(game.textbook_ui.volume_id==id,"The selected volume differs from the clicked tab: "+id)

func run() -> void:
	AudioServer.set_bus_mute(0,true)
	var game=load("res://scenes/main.tscn").instantiate()
	root.add_child(game)
	if not await wait_for(func():return game.bridge.ready_to_play,"Bridge unavailable"):return
	game.mentor_voice.enabled=false
	game.mode_choice=0
	game.go("modes")
	if not await click_named(game,"EnterMode"):return
	if not await wait_for(func():return game.textbook_ui.opened,"Menu click did not open textbook selector"):return

	for grade in range(1,7):
		if not await click_named(game,"TextbookGrade_"+str(grade)):return
		for term in [1,2]:
			var books:Array=game.data.curriculum.filter(func(book):
				return book.stage=="primary" and int(book.grade)==grade and int(book.term)==term
			)
			if not check(not books.is_empty(),"Missing textbook for grade %d term %d" % [grade,term]):return
			for book in books:
				var id:String=book.id
				if not await click_volume(game,id):return
				if not await click_named(game,"TextbookWholeVolume"):return
				if not check(game.textbook_ui.chosen()=="tb:"+id,"Incorrect whole-volume selection: "+id):return
				var unit_id:String=book.units.back().id
				if not await click_named(game,"TextbookUnit_"+unit_id):return
				if not check(game.textbook_ui.chosen()=="tb:"+id+"#"+unit_id,"Incorrect unit selection: "+id):return

	var saved_choice:String=game.textbook_ui.chosen()
	if not await click_named(game,"SaveTextbookPlan"):return
	if not await wait_for(func():return not game.textbook_ui.opened and game.data.bookSettings.selected==saved_choice,"Plan did not save the selected unit"):return
	if not await click_named(game,"OpenPrimaryTextbook"):return
	if not check(game.textbook_ui.chosen()==saved_choice,"Saved unit was not restored"):return
	if not await click_named(game,"TextbookGrade_6"):return
	if not check(game.textbook_ui.chosen()==saved_choice,"Clicking the active grade changed its volume or unit"):return

	if not await click_named(game,"TextbookGrade_5"):return
	if not await click_volume(game,"pep-primary-g5-s1-new"):return
	if not await click_named(game,"TextbookUnit_u1"):return
	await capture(game,"desktop-selector")
	if not await click_named(game,"StartTextbookAction"):return
	if not await wait_for(func():return game.page=="battle" and not game.textbook_ui.opened,"Start click did not enter battle"):return
	if not check(game.data.stage.pack=="tb:pep-primary-g5-s1-new#u1","Battle scope differs from actual selected buttons"):return
	if not check(game.data.choice.options.size()==4,"Battle missing answer choices"):return
	await capture(game,"desktop-battle")
	game.bridge.request("pause",{"value":true})
	if not await wait_for(func():return game.data.get("paused",false),"Battle pause timed out"):return

	root.size=Vector2i(960,540)
	game.mobile_ui.last_size=Vector2i.ZERO
	game.mobile_ui.sync(game)
	game.mobile_ui.enabled=true
	game.mobile_ui.canvas=Vector2(720,400)
	root.content_scale_factor=1.0
	root.content_scale_size=Vector2i(720,400)
	game.textbook_ui.open(game)
	await process_frame
	if not await click_named(game,"TextbookGrade_6"):return
	for book in game.data.curriculum:
		if book.stage=="primary" and int(book.grade)==6:
			if not await click_volume(game,book.id):return
	if not await click_named(game,"TextbookGrade_4"):return
	if not await click_volume(game,"pep-primary-g4-s2-new"):return
	var appendix=game.ui.get_node_or_null("TextbookUnit_numbers")
	if not check(appendix is Button and appendix.text.begins_with("附录"),"Supplement should have an appendix label"):return
	if not await click_named(game,"TextbookUnit_numbers"):return
	if not check(game.textbook_ui.chosen()=="tb:pep-primary-g4-s2-new#numbers","Mobile unit selection differed from the clicked buttons"):return
	await capture(game,"mobile-selector")
	# An unfinished mission blocks replacing it.
	if not check(game.ui.get_node("StartTextbookAction").disabled,"Active battle must not be silently replaced"):return
	if not await click_named(game,"CloseTextbook"):return
	if not await wait_for(func():return not game.textbook_ui.opened,"Mobile back click did not close selector"):return
	await capture(game,"mobile-battle")
	print("CURRICULUM_UI_QA_OK all twelve grade/semester scopes, whole volumes, units, saving and restoring, both grade five editions, desktop and mobile clicks")
	quit(0)
