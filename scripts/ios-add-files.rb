# Adds the app's own Swift files and GoogleService-Info.plist to the Xcode project
# (Capacitor's generated project doesn't know about them). Runs on the Mac builder.
require 'xcodeproj'
proj_path = ARGV[0] || 'ios/App/App.xcodeproj'
project = Xcodeproj::Project.open(proj_path)
target = project.targets.find { |t| t.name == 'App' } or abort('App target not found')
group = project.main_group['App'] or abort('App group not found')
changed = false
Dir.glob(File.join(File.dirname(proj_path), 'App', '*.swift')).each do |f|
  name = File.basename(f)
  next if group.files.any? { |r| r.path == name }
  ref = group.new_reference(name)
  target.source_build_phase.add_file_reference(ref)
  puts "added #{name}"
  changed = true
end
plist = 'GoogleService-Info.plist'
if File.exist?(File.join(File.dirname(proj_path), 'App', plist)) && group.files.none? { |r| r.path == plist }
  ref = group.new_reference(plist)
  target.resources_build_phase.add_file_reference(ref)
  puts "added #{plist}"
  changed = true
end
project.save if changed
