create database university_management_system;
use university_management_system;
create table roles(
    role_id int UNSIGNED auto_increment,
    name varchar(30) not null UNIQUE,
    primary key(role_id)
);
create table users(
    user_id int UNSIGNED auto_increment,
    role_id int UNSIGNED,
    constraint ufk_role_id
    foreign key (role_id) references roles(role_id),
    name varchar(100) not null,
    email varchar(100) not null UNIQUE,
    password_hash varchar(255) not null,
    phone varchar(20) null,
    status varchar(20) default 'active',
    created_at timestamp default current_timestamp,
    primary key (user_id)
);
create table campuses(
    campus_id int UNSIGNED auto_increment,
    name varchar(100) not null,
    address varchar(255) not null,
    primary key(campus_id)
);
create table book(
    book_id int UNSIGNED auto_increment,
    title varchar(100) not null,
    author varchar(100) not null,
    isbn varchar(30) UNIQUE,
    category VARCHAR(50) null,
    total_copies int UNSIGNED not null,
    available_copies int unsigned not null,
    CONSTRAINT chk_copies CHECK (available_copies <= total_copies),
    primary key(book_id)
);
create table buss(
    buss_id int UNSIGNED auto_increment,
    reg_number varchar(30) not null UNIQUE,
    capacity int UNSIGNED not null check (capacity>0),
    driver_name varchar(100) not null,
    driver_phone varchar(20) not null,
    PRIMARY key (buss_id)
);
create table routes(
    route_id int UNSIGNED AUTO_INCREMENT,
    start_point varchar(100) not null,
    end_point varchar(100) not null,
    fare decimal(10,2) not null check(fare>=0),
    primary key(route_id)
);
create table faculties(
    faculty_id int UNSIGNED auto_increment,
    campus_id int UNSIGNED,
    constraint ffk_campus_id
    foreign key(campus_id) references campuses(campus_id),
    name varchar(100) not null,
    primary key(faculty_id)
);
create table departments(
    dept_id int UNSIGNED auto_increment,
    faculty_id int UNSIGNED,
    constraint dfk_faculty_id
    foreign key(faculty_id) references faculties(faculty_id),
    name varchar(100) not null,
    code varchar(20) not null,
    primary key(dept_id),
    unique(faculty_id, code)
);
create table programs(
    program_id int UNSIGNED auto_increment,
    dept_id int UNSIGNED,
    constraint pfk_dept_id
    foreign key(dept_id) references departments(dept_id),
    duration_year int UNSIGNED not null,
    name varchar(30) not null check (duration_year > 0),
    primary key(program_id)
);

create table batches(
    batch_id int UNSIGNED auto_increment,
    program_id int UNSIGNED,
    constraint bfk_program_id
    foreign key (program_id) references programs(program_id),
    year year not null,
    name varchar(30) not null,
    primary key (batch_id),
    unique(program_id, year, name)
);

create table semesters(
    semester_id int UNSIGNED auto_increment,
    program_id int UNSIGNED,
    constraint sfk_program_id
    foreign key (program_id) references programs(program_id),
    name varchar(50) not null,
    start_date date not null,
    end_date date not null,
    primary key(semester_id),
    cONSTRAINT chk_semester_dates CHECK (end_date >= start_date)
);


create table teachers(
    teacher_id int UNSIGNED auto_increment,
    user_id INT UNSIGNED unique,
    constraint tfk_user_id
    foreign key (user_id) references users(user_id),
    dept_id int UNSIGNED,
    constraint tfk_dept_id
    foreign key (dept_id) references departments(dept_id),
    designation varchar(60) not null,
    joining_date date not null,
    primary key(teacher_id)
);
create table courses(
    course_id int UNSIGNED auto_increment,
    dept_id int UNSIGNED,
    constraint cfk_dept_id
    foreign key (dept_id) references departments(dept_id),
    code varchar(20) not null unique,
    title varchar(100) not null,
    credit decimal(3,1) not null, check (credit>0),
    primary key(course_id)
);
create table students(
    student_id int UNSIGNED AUTO_INCREMENT,
    user_id int UNSIGNED unique,
    constraint stfk_user_id
    foreign key(user_id) references users(user_id),
    student_id_no varchar(30) not null unique,
    batch_id INT UNSIGNED,
    constraint stfk_batch_id
    foreign key (batch_id) references batches(batch_id),
    admission_date date not null,
    primary key (student_id)
);
create table book_loan(
    book_loan_id int UNSIGNED auto_increment,
    book_id int unsigned,
    constraint blfk_book_id
    foreign key(book_id) references book(book_id),
    user_id int unsigned,
    constraint blfk_user_id
    foreign key (user_id) references users(user_id),
    issue_date date not null,
    due_date date not null,
    return_date date null,
    status varchar(20) DEFAULT 'borrowed',
    primary key(book_loan_id)
);
delimiter //
create trigger check_date_book_loan
before insert on book_loan
for each row
begin
    if new.due_date < new.issue_date THEN
        SIGNAL SQLSTATE '45000'
        set MESSAGE_TEXT='due_date >= issue_date';
    end if;
end //
delimiter ;

create table fines(
    fine_id int UNSIGNED auto_increment,
    book_loan_id int unsigned,
    constraint fifk_book_loan_id
    foreign key (book_loan_id) references book_loan(book_loan_id),
    amount decimal(10, 2) not null check (amount>0),
    is_paid boolean default false,
    primary key (fine_id)
);
create table invoices(
    invoice_id int UNSIGNED auto_increment,
    student_id int UNSIGNED,
    constraint infk_student_id
    foreign key(student_id) references students(student_id),
    issue_date date not null,
    due_date date not null,
    total_amount decimal(10,2) not null,
    status varchar(20) default 'unpaid',
    primary key(invoice_id)
);
delimiter //
create trigger check_contraint
before insert on invoices
for each row 
begin 
    if new.total_amount<0 or new.due_date < new.issue_date THEN SIGNAL SQLSTATE '45000'
        set MESSAGE_TEXT = 'new.total_amount>=0 and new.due_date >=new.issue_date';
    end if;
end //
delimiter ;

create table payments(
    payment_id int unsigned auto_increment,
    invoice_id int unsigned,
    constraint pyfk_invoice_id
    foreign key (invoice_id) references invoices(invoice_id),
    amount_paid decimal(10,2) not null check (amount_paid>0),
    payment_date DATETIME default now(),
    method varchar(30) not null,
    primary key(payment_id)
);
create table hostel_rooms(
    hostel_room_id int UNSIGNED auto_increment,
    room_number varchar(20) not null,
    capacity int UNSIGNED not null,
    occupied int UNSIGNED default 0,
    primary key (hostel_room_id)
);
DELIMITER //
create trigger constraint_hostel_rooms
before insert on hostel_rooms
for each row 
begin  
    if new.occupied > new.capacity then
        signal sqlstate '45000'
        set MESSAGE_TEXT = 'occupied > capacity';
    end if;
end //
delimiter ;

create table hostel_allocations(
    hostel_allocation_id int unsigned auto_increment,
    student_id int unsigned,
    constraint hafk_student_id
    foreign key(student_id) references students(student_id),
    hostel_room_id int unsigned,
    constraint hafk_hostel_room_id
    foreign key (hostel_room_id) references hostel_rooms(hostel_room_id),
    allotment_date date not null,
    primary key(hostel_allocation_id)
);
create table transport_allocations(
    transport_allocation_id int unsigned auto_increment,
    student_id int UNSIGNED,
    constraint tafk_student_id
    foreign key(student_id) references students(student_id),
    buss_id int unsigned,
    constraint tafk_buss_id
    foreign key(buss_id) references buss(buss_id),
    route_id int unsigned,
    constraint tafk_route_id
    foreign key(route_id) references routes(route_id),
    primary key(transport_allocation_id)
);
create table lab_equipments( 
    lab_equipment int unsigned auto_increment,
    name varchar(100) not null,
    total_qty int UNSIGNED not null,
    available_qty int unsigned not null,
    `condition` varchar(50) not null,
    primary key(lab_equipment),
    constraint chk_available_qty check (available_qty <= total_qty)
);

create table rooms(
    room_id int unsigned AUTO_INCREMENT,
    room_no varchar(20) not null,
    capacity int UNSIGNED not null check(capacity>0),
    primary key (room_id)
);
create table curricula(
    program_id INT UNSIGNED,
    constraint crfk_program_id
    foreign key(program_id) references programs(program_id),
    course_id int UNSIGNED,
    constraint crfk_course_id
    foreign key (course_id) references courses(course_id),
    semester_id int UNSIGNED,
    constraint crlfk_semester_id
    foreign key(semester_id) references semesters(semester_id),
    primary key(program_id, course_id, semester_id)
);

create table sections(
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    capacity int UNSIGNED not null,
    constraint secfk_course_id
    foreign key (course_id) references courses(course_id),
    constraint secfk_semester_id
    foreign key (semester_id) references semesters(semester_id),
    PRIMARY key(course_id, semester_id)
);
create table course_registration(
    student_id int UNSIGNED,
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    status VARCHAR(20) not null,
    reg_date date not null,
    constraint cregfk_student_id
    Foreign Key (student_id) REFERENCES students(student_id),
    constraint cregfk_course_id
    Foreign Key (course_id) REFERENCES courses(course_id),
    constraint cregfk_semester_id
    Foreign Key (semester_id) REFERENCES semesters(semester_id),
    PRIMARY key(student_id, course_id, semester_id)
);
create table class_schedules(
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    room_id int UNSIGNED,
    start_time time,
    end_time time not null,
    constraint csfk_section
    foreign key (course_id, semester_id) references sections(course_id, semester_id),
    constraint csfk_room_id
    foreign key (room_id) references rooms(room_id),
    primary key(course_id, semester_id, start_time, room_id),
    constraint check_time check(end_time > start_time)
);
create table attendance_logs(
    student_id int UNSIGNED,
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    date date,
    status varchar(20) not null,
    constraint atlfk_student_id
    foreign key (student_id) references students(student_id),
    constraint atlfk_section
    foreign key (course_id, semester_id) references sections(course_id, semester_id),
    primary key(student_id, course_id, semester_id, date)
);
create table exams(
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    exam_type varchar(30),
    total_marks decimal(6,2) not null check(total_marks>0),
    exam_date date not null,
    constraint exfk_section
    foreign key(course_id, semester_id) references sections(course_id, semester_id),
    PRIMARY key (course_id, semester_id, exam_type)
);
create table marks(
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    exam_type varchar(30),
    student_id int UNSIGNED,
    obtained_marks decimal(6,2) not null check(obtained_marks >=0),
    constraint mkfk_course_id
    foreign key (course_id, semester_id, exam_type) references exams(course_id, semester_id, exam_type),
    constraint mkfk_student
    foreign key (student_id) references students(student_id),
    primary key(course_id, semester_id, exam_type, student_id)
);

create table grades(
    student_id int UNSIGNED,
    course_id int unsigned,
    semester_id int unsigned,
    grade_letter varchar(3) not null,
    grade_point decimal(3,2) not null,
    constraint grfk_student_id
    foreign key (student_id) references students(student_id),
    constraint grfk_course_id
    foreign key (course_id) references courses(course_id),
    constraint grfk_semester_id
    foreign key (semester_id) references semesters(semester_id),
    primary key(student_id, course_id, semester_id)
);
create table transcripts(
    student_id int unsigned,
    semester_id int UNSIGNED,
    gpa decimal(3,2) not null,
    cgpa decimal(3,2) not null,
    generated_at datetime DEFAULT now(),
    constraint trfk_student_id
    foreign key (student_id) references students(student_id),
    constraint trfk_semester_id
    Foreign Key (semester_id) REFERENCES semesters(semester_id),
    primary key(student_id, semester_id)
);
create table fees(
    program_id int unsigned,
    semester_id int UNSIGNED,
    invoice_id int UNSIGNED,
    fee_type varchar(50),
    constraint fefk_program_id
    foreign key(program_id) references programs(program_id),
    constraint fefk_semester_id
    foreign key(semester_id) references semesters(semester_id),
    constraint fefk_invoice_id
    foreign key(invoice_id) references invoices(invoice_id),
    primary key(program_id, semester_id, fee_type)
);

create table section_teacher_assignments(
    course_id int UNSIGNED,
    semester_id int UNSIGNED,
    teacher_id int UNSIGNED,
    user_id int UNSIGNED,
    constraint sta_fk_section
    foreign key(course_id, semester_id) references sections(course_id, semester_id),
    constraint sta_fk_teacher
    foreign key(teacher_id) references teachers(teacher_id),
    constraint sta_fk_user
    foreign key(user_id) references users(user_id),
    primary key(course_id, semester_id)
);

