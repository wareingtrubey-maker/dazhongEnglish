extends RefCounted

const T=preload("res://scripts/design_tokens.gd")
const GRADE_NAMES=["", "一年级", "二年级", "三年级", "四年级", "五年级", "六年级"]
const GAP=8.0

var opened=false
var volume_id=""
var unit_id=""

func volumes(h) -> Array:
	var curriculum:Array=h.data.get("curriculum",[])
	return curriculum.filter(func(volume):return volume.get("stage")=="primary")

func grades_for(books:Array) -> Array[int]:
	var grades:Array[int]=[]
	for book in books:
		var grade=int(book.grade)
		if grade not in grades:grades.append(grade)
	grades.sort()
	return grades

func books_for_grade(books:Array,grade:int) -> Array:
	var grade_books:Array=[]
	for term in [1,2]:
		for book in books:
			if int(book.grade)==grade and int(book.term)==term:grade_books.append(book)
	return grade_books

func current_book(h) -> Dictionary:
	for book in volumes(h):
		if book.id==volume_id:return book
	return {}

func open(h) -> void:
	opened=true
	var selected=str(h.data.get("bookSettings",{}).get("selected",""))
	if selected.begins_with("tb:"):
		var parts=selected.substr(3).split("#",false,1)
		if not parts.is_empty():
			volume_id=parts[0]
			unit_id=parts[1] if parts.size()>1 else ""
	h.error_text=""
	h.rebuild()
	h.queue_redraw()

func close(h) -> void:
	opened=false
	h.rebuild()
	h.queue_redraw()

func bounds(h) -> Rect2:
	var canvas:Vector2=h.mobile_ui.canvas if h.mobile_ui.enabled else T.CANVAS
	return Rect2(16,16,canvas.x-32,canvas.y-32) if h.mobile_ui.enabled else Rect2(160,80,960,560)

func chosen() -> String:
	return "tb:"+volume_id+("#"+unit_id if not unit_id.is_empty() else "")

func choose_volume(h,id:String) -> void:
	if volume_id==id:return
	volume_id=id
	unit_id=""
	h.error_text=""
	h.rebuild()
	h.queue_redraw()

func choose_unit(h,id:String) -> void:
	unit_id=id
	h.error_text=""
	h.rebuild()
	h.queue_redraw()

func cell(area:Rect2,index:int,columns:int,height:float) -> Rect2:
	var width=(area.size.x-GAP*(columns-1))/columns
	var row=floori(float(index)/columns)
	return Rect2(area.position+Vector2((index%columns)*(width+GAP),row*(height+GAP)),Vector2(width,height))

func picker_button(h,label:String,rect:Rect2,callback:Callable,id:String,accent=false,disabled=false) -> Button:
	var button:Button
	if h.mobile_ui.enabled:
		button=h.mobile_ui.button(h,label,rect,callback,accent,disabled,id)
	else:
		button=h.button(label,rect,callback,accent,disabled)
		button.name=id
	button.clip_text=true
	button.text_overrun_behavior=TextServer.OVERRUN_TRIM_ELLIPSIS
	button.add_theme_font_size_override("font_size",14 if h.mobile_ui.enabled else 17)
	button.size=rect.size
	return button

func build(h) -> void:
	var panel=bounds(h)
	var area=panel.grow(-16)
	var portrait=bool(h.mobile_ui.enabled and h.mobile_ui.portrait)
	var compact=bool(h.mobile_ui.enabled and not portrait)
	var footer=Rect2(area.position.x,area.end.y-36,area.size.x,36)
	picker_button(h,"返回",cell(footer,0,3,36),func():close(h),"CloseTextbook")

	var books=volumes(h)
	if books.is_empty():return
	var grades=grades_for(books)
	var book=current_book(h)
	if book.is_empty():
		book=books_for_grade(books,grades[0])[0]
		volume_id=book.id
		unit_id=""
	var grade_books=books_for_grade(books,int(book.grade))
	var grade_height=34.0 if compact else 42.0
	var grade_area=Rect2(area.position+Vector2(0,30),area.size)
	var grade_columns=mini(grades.size(),3) if portrait and grades.size()>4 else grades.size()
	for i in grades.size():
		var grade=grades[i]
		var first:Dictionary=books_for_grade(books,grade)[0]
		var selected_grade=grade==int(book.grade)
		picker_button(h,GRADE_NAMES[grade],cell(grade_area,i,grade_columns,grade_height),func():
			if not selected_grade:choose_volume(h,first.id)
		,"TextbookGrade_"+str(grade),selected_grade)

	var grade_bottom=cell(grade_area,grades.size()-1,grade_columns,grade_height).end.y
	var volume_area=Rect2(area.position.x,grade_bottom+GAP,area.size.x,0)
	var volume_height=34.0 if compact else 42.0
	var volume_columns=mini(grade_books.size(),3) if portrait else grade_books.size()
	for i in grade_books.size():
		var volume:Dictionary=grade_books[i]
		var same_term=grade_books.filter(func(other):return other.term==volume.term).size()
		var term_label="上册" if int(volume.term)==1 else "下册"
		var label=str(volume.name) if same_term>1 else term_label
		if portrait and same_term>1 and label.contains(" · "):
			label=term_label.left(1)+"·"+label.get_slice(" · ",1)
		var tab=picker_button(h,label,cell(volume_area,i,volume_columns,volume_height),
			func():choose_volume(h,volume.id),"TextbookVolume_"+str(volume.id),volume.id==volume_id)
		tab.tooltip_text=str(volume.edition)

	var volume_bottom=cell(volume_area,grade_books.size()-1,volume_columns,volume_height).end.y
	var unit_area=Rect2(area.position.x,volume_bottom+2*GAP,area.size.x,0)
	var unit_columns=2 if portrait else 4 if compact else 3
	var unit_rows=ceili(float(book.units.size()+1)/unit_columns)
	var summary_height=122 if portrait else 76
	var unit_height=minf(62,(footer.position.y-summary_height-unit_area.position.y-GAP*(unit_rows-1))/unit_rows)
	picker_button(h,"整册 · %d 词" % book.get("uniqueCount",book.count),cell(unit_area,0,unit_columns,unit_height),
		func():choose_unit(h,""),"TextbookWholeVolume",unit_id.is_empty())
	for i in book.units.size():
		var unit:Dictionary=book.units[i]
		var unit_title=str(unit.title)
		var appendix=unit_title.begins_with("附录")
		var prefix="附录" if appendix else "Unit %d" % unit.no if book.get("grouping")=="unit" else "行动 %d" % unit.no
		var word_count=int(unit.get("uniqueCount",unit.count))
		var spelled=int(unit.get("spelled",0))
		var label=prefix+(" · 已拼 %d/%d" % [spelled,word_count] if spelled>0 else " · %d 词" % word_count)
		var separator=" · " if appendix else " "
		if unit_height>=44 and unit_title.begins_with(prefix+separator):
			label+="\n"+unit_title.trim_prefix(prefix+separator)
		var button=picker_button(h,label,cell(unit_area,i+1,unit_columns,unit_height),
			func():choose_unit(h,unit.id),"TextbookUnit_"+str(unit.id),unit_id==unit.id)
		button.tooltip_text=unit.title

	var save_label="保存计划" if portrait else "保存学习计划"
	picker_button(h,save_label,cell(footer,1,3,36),func():
		h.bridge.request("book_plan_save",{"id":chosen(),"batch":h.data.study.settings.batch,"goal":h.data.study.settings.goal,"difficulty":"all"})
	,"SaveTextbookPlan")
	var active=not h.state().is_empty() and h.state().get("outcome")==null
	picker_button(h,"开始学习",cell(footer,2,3,36),func():
		h.bridge.request("curriculum_practice",{"id":chosen()})
	,"StartTextbookAction",true,active)

func draw(h) -> void:
	var panel=bounds(h)
	var area=panel.grow(-16)
	var canvas:Vector2=h.mobile_ui.canvas if h.mobile_ui.enabled else T.CANVAS
	h.draw_rect(Rect2(Vector2.ZERO,canvas),T.INK)
	h.panel(panel,T.SURFACE,T.EDGE)
	h.text_at("小学词汇行动",area.position.x,area.position.y+20,24,T.GREEN)
	var book=current_book(h)
	if book.is_empty():
		h.text_at("暂无可用教材",area.position.x,area.position.y+85,16,T.MUTED)
		return

	var unit:Dictionary={}
	for candidate in book.units:
		if candidate.id==unit_id:
			unit=candidate
			break
	var scope=book if unit.is_empty() else unit
	var title="整册词汇" if unit.is_empty() else str(unit.title)
	var progress="%d 词 · 已拼 %d" % [scope.get("uniqueCount",scope.count),scope.get("spelled",0)]
	var portrait=bool(h.mobile_ui.enabled and h.mobile_ui.portrait)
	var summary_y=area.end.y-(137 if portrait else 92)
	var x=area.position.x
	var width=area.size.x
	h.text_at(title,x,summary_y,16,T.GREEN,width)
	if portrait:
		h.text_at(progress,x,summary_y+20,12,T.MUTED,width)
	else:
		h.text_at(progress,area.end.x-130,summary_y,12,T.MUTED,130)
	var edition_y=summary_y+(38 if portrait else 18)
	h.text_at(str(book.edition),x,edition_y,12,T.MUTED,width)
	var notice=str(book.get("notice",""))
	if not h.error_text.is_empty():
		h.wrapped(str(h.error_text),Rect2(x,edition_y+18,width,36),12,T.RED)
	elif portrait:
		h.wrapped(notice,Rect2(x,edition_y+18,width,36),12,T.MUTED)
	else:
		h.text_at(notice,x,edition_y+18,12,T.MUTED,width)
